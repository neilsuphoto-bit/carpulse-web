import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import crypto from "node:crypto";
import { hashPin } from "../lib/pin.js";
import { audit, clearFailures, clientIp, isRateLimited, recordFailure, RATE_LIMIT_MESSAGE } from "../lib/guard.js";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const BUCKET = process.env.AWS_S3_BUCKET;

function normalizePlate(raw) {
  return (raw || "").split("/")[0].trim().replace(/[\s-]+/g, "").toUpperCase();
}

async function getJson(key, fallback = null) {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    const str = await res.Body.transformToString();
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

async function putJson(key, data) {
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: JSON.stringify(data, null, 2),
      ContentType: "application/json",
    })
  );
}

function resolveRelativeKey(path, plate) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) {
    return path;
  }
  const clean = path.replace(/^\/+/, "");
  if (clean.startsWith(`${plate}/`) || clean.startsWith("events/")) return clean;
  return `${plate}/${clean}`;
}

function pickBestCover(profile, plate) {
  const albums = Array.isArray(profile?.albums) ? profile.albums : [];
  for (const album of albums) {
    if (album?.cover) return resolveRelativeKey(album.cover, plate);
    if (Array.isArray(album?.photos) && album.photos.length > 0) {
      return resolveRelativeKey(album.photos[0], plate);
    }
  }
  if (profile?.avatar) return resolveRelativeKey(profile.avatar, plate);
  return "";
}

async function listAllProfileObjects() {
  const objects = [];
  let continuationToken = undefined;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: "profiles/",
        ContinuationToken: continuationToken,
      })
    );
    if (Array.isArray(res.Contents)) {
      for (const item of res.Contents) {
        if (item.Key && item.Key.endsWith(".json") && item.Key !== "profiles/") {
          objects.push(item);
        }
      }
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken && objects.length < 300);
  return objects;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const masterKey = (process.env.ADMIN_MASTER_KEY || "").trim();
  if (!masterKey) {
    return res.status(500).json({
      error: "伺服器尚未完成管理設定，請聯絡站方。",
    });
  }

  const providedKey = (
    req.headers["x-admin-key"] ||
    req.body?.adminKey ||
    ""
  ).trim();

  const limitKey = `admin:${clientIp(req)}`;
  if (isRateLimited(limitKey)) {
    audit("admin_auth", null, "rate_limited");
    return res.status(429).json({ error: RATE_LIMIT_MESSAGE });
  }
  // 常數時間比較（先雜湊再比，避免長度洩漏）
  const digest = (v) => crypto.createHash("sha256").update(String(v)).digest();
  if (!providedKey || !crypto.timingSafeEqual(digest(providedKey), digest(masterKey))) {
    recordFailure(limitKey);
    audit("admin_auth", null, "rejected");
    return res.status(403).json({ error: "管理員金鑰錯誤，拒絕存取。" });
  }
  clearFailures(limitKey);

  const { action } = req.body || {};
  if (action && action !== "verify" && action !== "dashboard") {
    audit(`admin:${action}`, normalizePlate(req.body?.plate) || null, "invoked");
  }

  try {
    // 1. 驗證登入金鑰
    if (action === "verify") {
      return res.status(200).json({ ok: true, message: "驗證通過" });
    }

    // 2. 讀取完整真實儀表板資料（cars.json + profiles/* + events.json）
    if (action === "dashboard") {
      const [carsRaw, eventsRaw, profileObjects] = await Promise.all([
        getJson("cars.json", []),
        getJson("events.json", []),
        listAllProfileObjects(),
      ]);

      const cars = Array.isArray(carsRaw) ? carsRaw : [];
      const events = Array.isArray(eventsRaw) ? eventsRaw : [];
      const homeIndexMap = new Map();
      cars.forEach((c, idx) => homeIndexMap.set(normalizePlate(c.plate), idx));

      const fetched = await Promise.allSettled(
        profileObjects.map(async (obj) => {
          const data = await getJson(obj.Key, null);
          if (!data) return null;
          const filePlate = obj.Key.replace(/^profiles\//, "").replace(/\.json$/i, "");
          const plate = normalizePlate(data.plate || filePlate);
          const albums = Array.isArray(data.albums) ? data.albums : [];
          const photoCount = albums.reduce(
            (sum, a) => sum + (Array.isArray(a?.photos) ? a.photos.length : 0),
            0
          );
          const homeIndex = homeIndexMap.has(plate) ? homeIndexMap.get(plate) : -1;

          return {
            plate,
            name: data.name || plate,
            car_model: data.car_model || "",
            owner_name: data.owner_name || "",
            location: data.location || "",
            ig_handle: data.ig_handle || "",
            bio: data.bio || "",
            avatar: data.avatar || "",
            bestCover: pickBestCover(data, plate),
            hasPin: Boolean(data.owner_pin),
            albumCount: albums.length,
            photoCount,
            albums: albums.map((a, idx) => ({
              albumIndex: idx,
              title: a?.title || "未命名相簿",
              cover: a?.cover || (Array.isArray(a?.photos) ? a.photos[0] || "" : ""),
              photos: Array.isArray(a?.photos) ? a.photos : [],
              isUgc: Boolean(a?.isUgc),
            })),
            onHome: homeIndex !== -1,
            homeIndex,
            lastModified: obj.LastModified ? new Date(obj.LastModified).toISOString() : null,
          };
        })
      );

      const profiles = fetched
        .filter((r) => r.status === "fulfilled" && r.value)
        .map((r) => r.value)
        .sort((a, b) => {
          const ta = a.lastModified ? Date.parse(a.lastModified) : 0;
          const tb = b.lastModified ? Date.parse(b.lastModified) : 0;
          return tb - ta;
        });

      const albumsFeed = [];
      profiles.forEach((p) => {
        p.albums.forEach((a) => {
          albumsFeed.push({
            plate: p.plate,
            car_model: p.car_model || p.name,
            owner_name: p.owner_name,
            lastModified: p.lastModified,
            ...a,
          });
        });
      });

      const totalOwnerPhotos = profiles.reduce((sum, p) => sum + p.photoCount, 0);
      const totalEventPhotos = events.reduce(
        (sum, ev) => sum + (Array.isArray(ev?.photos) ? ev.photos.length : 0),
        0
      );

      return res.status(200).json({
        ok: true,
        stats: {
          totalProfiles: profiles.length,
          totalHomeCars: cars.length,
          totalEvents: events.length,
          totalOwnerPhotos,
          totalEventPhotos,
          totalPhotos: totalOwnerPhotos + totalEventPhotos,
        },
        cars,
        profiles,
        albumsFeed,
        events,
      });
    }

    // 3. 車主 PIN 碼救援（重設新密碼，或留空解除鎖定讓車主重新認領）
    if (action === "reset_pin") {
      const plate = normalizePlate(req.body.plate);
      const newPin = (req.body.newPin || "").trim();
      if (!plate) return res.status(400).json({ error: "缺少車牌號碼" });

      const key = `profiles/${plate}.json`;
      const profile = await getJson(key, null);
      if (!profile) return res.status(404).json({ error: `找不到車牌 ${plate} 的檔案` });

      if (newPin && !/^\d{4,6}$/.test(newPin)) {
        return res.status(400).json({ error: "PIN 須為 4-6 碼數字" });
      }
      profile.owner_pin = newPin ? hashPin(newPin) : "";
      await putJson(key, profile);

      return res.status(200).json({
        ok: true,
        message: newPin
          ? `已將 ${plate} 的管理密碼重設完成`
          : `已解除 ${plate} 的 PIN 碼鎖定，車主可重新設定密碼認領`,
      });
    }

    // 4. 強制刪除車主相簿並自動同步首頁封面
    if (action === "delete_album") {
      const plate = normalizePlate(req.body.plate);
      const albumIndex = Number(req.body.albumIndex);
      if (!plate || Number.isNaN(albumIndex)) {
        return res.status(400).json({ error: "缺少車牌或相簿索引" });
      }

      const key = `profiles/${plate}.json`;
      const profile = await getJson(key, null);
      if (!profile || !Array.isArray(profile.albums) || !profile.albums[albumIndex]) {
        return res.status(404).json({ error: "找不到指定的相簿" });
      }

      const removedTitle = profile.albums[albumIndex]?.title || "該相簿";
      profile.albums.splice(albumIndex, 1);
      await putJson(key, profile);

      // 同步更新 cars.json 封面（原地更新，不改變排序）
      const cars = await getJson("cars.json", []);
      if (Array.isArray(cars)) {
        const idx = cars.findIndex((c) => normalizePlate(c.plate) === plate);
        if (idx !== -1) {
          cars[idx].cover = pickBestCover(profile, plate);
          cars[idx].updatedAt = new Date().toISOString();
          await putJson("cars.json", cars);
        }
      }

      return res.status(200).json({ ok: true, message: `已強制下架 ${plate} 的「${removedTitle}」` });
    }

    // 5. 將車主置頂至首頁精選牆（cars.json）
    if (action === "pin_to_home") {
      const plate = normalizePlate(req.body.plate);
      if (!plate) return res.status(400).json({ error: "缺少車牌號碼" });

      const profile = await getJson(`profiles/${plate}.json`, null);
      if (!profile) return res.status(404).json({ error: `找不到 ${plate} 的車籍檔案` });

      let cars = await getJson("cars.json", []);
      if (!Array.isArray(cars)) cars = [];
      cars = cars.filter((c) => normalizePlate(c.plate) !== plate);

      cars.unshift({
        plate,
        name: profile.car_model || profile.name || plate,
        cover: pickBestCover(profile, plate),
        location: profile.location || "",
        updatedAt: new Date().toISOString(),
      });

      await putJson("cars.json", cars);
      return res.status(200).json({ ok: true, message: `已將 ${plate} 置頂於首頁精選牆第一位` });
    }

    // 6. 將車主從首頁精選牆隱藏（保留車籍與展間連結）
    if (action === "hide_from_home") {
      const plate = normalizePlate(req.body.plate);
      if (!plate) return res.status(400).json({ error: "缺少車牌號碼" });

      let cars = await getJson("cars.json", []);
      if (!Array.isArray(cars)) cars = [];
      cars = cars.filter((c) => normalizePlate(c.plate) !== plate);
      await putJson("cars.json", cars);

      return res.status(200).json({ ok: true, message: `已將 ${plate} 移出首頁曝光（個人展間仍可搜尋）` });
    }

    // 7. 徹底刪除違規／假車籍檔案（同時移出首頁）
    if (action === "delete_profile") {
      const plate = normalizePlate(req.body.plate);
      if (!plate) return res.status(400).json({ error: "缺少車牌號碼" });

      await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `profiles/${plate}.json` }));

      let cars = await getJson("cars.json", []);
      if (Array.isArray(cars)) {
        cars = cars.filter((c) => normalizePlate(c.plate) !== plate);
        await putJson("cars.json", cars);
      }

      return res.status(200).json({ ok: true, message: `已徹底刪除 ${plate} 的車籍檔案並下架` });
    }

    // 8. 編輯車聚活動資訊（events.json）
    if (action === "update_event") {
      const { eventId, title, date, location, description, cover } = req.body;
      if (!eventId) return res.status(400).json({ error: "缺少活動 ID" });

      const events = await getJson("events.json", []);
      if (!Array.isArray(events)) return res.status(404).json({ error: "找不到 events.json" });

      const idx = events.findIndex((ev) => ev.id === eventId);
      if (idx === -1) return res.status(404).json({ error: "找不到該場活動" });

      events[idx] = {
        ...events[idx],
        title: (title || "").trim() || events[idx].title,
        date: (date || "").trim(),
        location: (location || "").trim(),
        description: (description || "").trim(),
        cover: (cover || "").trim() || events[idx].cover,
      };

      await putJson("events.json", events);
      return res.status(200).json({ ok: true, message: `已更新活動「${events[idx].title}」` });
    }

    // 9. 調整車聚活動順序（決定首頁第一張與輪播優先順序）
    if (action === "move_event") {
      const { eventId, direction } = req.body;
      const events = await getJson("events.json", []);
      if (!Array.isArray(events)) return res.status(404).json({ error: "找不到 events.json" });

      const idx = events.findIndex((ev) => ev.id === eventId);
      const targetIdx = idx + Number(direction);
      if (idx === -1 || targetIdx < 0 || targetIdx >= events.length) {
        return res.status(400).json({ error: "無法再移動順序" });
      }

      [events[idx], events[targetIdx]] = [events[targetIdx], events[idx]];
      await putJson("events.json", events);
      return res.status(200).json({ ok: true, message: "活動排序已更新" });
    }

    // 10. 從活動列表移除場次（僅移出 events.json，不誤刪 S3 原始照片夾）
    if (action === "delete_event") {
      const { eventId } = req.body;
      let events = await getJson("events.json", []);
      if (!Array.isArray(events)) return res.status(404).json({ error: "找不到 events.json" });

      const target = events.find((ev) => ev.id === eventId);
      if (!target) return res.status(404).json({ error: "找不到該場活動" });

      events = events.filter((ev) => ev.id !== eventId);
      await putJson("events.json", events);
      return res.status(200).json({
        ok: true,
        message: `已將「${target.title}」從前台下架（S3 原始相片夾仍安全保留）`,
      });
    }

    return res.status(400).json({ error: `不支援的操作類型：${action}` });
  } catch (err) {
    console.error("Admin Action Error:", err);
    return res.status(500).json({ error: `伺服器執行失敗：${err.message}` });
  }
}
