import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { hashPin, verifyPin } from "../lib/pin.js";
import { audit, clearFailures, clientIp, isRateLimited, recordFailure, RATE_LIMIT_MESSAGE } from "../lib/guard.js";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

/**
 * 標準化車牌格式（去除空白與橫線並轉大寫）
 */
function normalizePlate(raw) {
  return String(raw || '')
    .split('/')[0]
    .trim()
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

/**
 * 將相對路徑轉為完整的 S3 公開網址，確保 cars.json 與各頁讀取一致
 */
function toFullS3Url(path, plate, bucketName, region) {
  if (!path || typeof path !== 'string') return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  const cleanPath = path.replace(/^\/+/, '');
  const baseUrl = `https://${bucketName}.s3.${region}.amazonaws.com`;
  if (
    cleanPath.startsWith(`${plate}/`) ||
    cleanPath.startsWith('events/') ||
    cleanPath.startsWith('profiles/')
  ) {
    return `${baseUrl}/${cleanPath}`;
  }
  return `${baseUrl}/${plate}/${cleanPath}`;
}

/**
 * 若前端傳入的是 Base64 大頭貼，直接轉存為 S3 獨立圖檔並回傳網址
 * （避免 Base64 塞爆 profiles/<車牌>.json 與 cars.json）
 */
async function uploadAvatarIfBase64(avatarValue, plate, bucketName, region) {
  if (!avatarValue || typeof avatarValue !== 'string' || !avatarValue.startsWith('data:image/')) {
    return avatarValue || '';
  }

  const matches = avatarValue.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!matches) return '';

  const mimeType = matches[1];
  const base64Data = matches[2];
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const buffer = Buffer.from(base64Data, 'base64');
  const avatarKey = `${plate}/avatar_${Date.now()}.${ext}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: avatarKey,
      Body: buffer,
      ContentType: mimeType,
    })
  );

  return `https://${bucketName}.s3.${region}.amazonaws.com/${avatarKey}`;
}

/**
 * 挑選最適合顯示在首頁精選牆的封面圖
 * 優先順序：最新車主相簿第一張愛車照 -> 車主大頭貼 -> 舊清單既有封面
 */
function pickShowcaseCover(profile, existingCarEntry, plate, bucketName, region) {
  const albums = Array.isArray(profile.albums) ? profile.albums : [];
  for (const album of albums) {
    if (album && Array.isArray(album.photos) && album.photos.length > 0 && album.photos[0]) {
      return toFullS3Url(album.photos[0], plate, bucketName, region);
    }
    if (album && album.cover) {
      return toFullS3Url(album.cover, plate, bucketName, region);
    }
  }

  if (profile.avatar) {
    return toFullS3Url(profile.avatar, plate, bucketName, region);
  }

  if (existingCarEntry && existingCarEntry.cover) {
    return existingCarEntry.cover;
  }

  return '';
}

/**
 * 自動同步更新 S3 根目錄的 cars.json（最新建檔/更新的車主自動置頂）
 */
async function syncCarsIndex(profile, plate, bucketName, region) {
  const indexKey = 'cars.json';
  let carsList = [];

  // 1. 讀取現有的 cars.json（若 S3 尚未建立則從空陣列開始）
  try {
    const getRes = await s3.send(new GetObjectCommand({ Bucket: bucketName, Key: indexKey }));
    const rawText = await getRes.Body.transformToString();
    const parsed = JSON.parse(rawText);
    if (Array.isArray(parsed)) {
      carsList = parsed;
    }
  } catch (e) {
    carsList = [];
  }

  // 2. 尋找該車牌是否已在清單中，並抽出其原本資料作為備援
  const existingEntry = carsList.find((item) => normalizePlate(item?.plate) === plate) || null;
  const filteredList = carsList.filter((item) => normalizePlate(item?.plate) !== plate);

  // 3. 組裝最新首頁展示卡片資料（嚴格不寫入 owner_pin 等敏感資訊）
  const coverUrl = pickShowcaseCover(profile, existingEntry, plate, bucketName, region);
  const displayName =
    (profile.car_model && profile.car_model.trim()) ||
    (profile.name ? String(profile.name).replace(new RegExp(`^${plate}\\s*//\\s*`, 'i'), '').trim() : '') ||
    (existingEntry && existingEntry.name) ||
    '';

  const updatedEntry = {
    plate,
    name: displayName,
    cover: coverUrl,
    location: profile.location || '',
    updatedAt: new Date().toISOString(),
  };

  // 4. 置頂插入最新更新的車主，並保留最新 80 台避免索引檔過度膨脹
  const nextCarsList = [updatedEntry, ...filteredList].slice(0, 80);

  await s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: indexKey,
      Body: JSON.stringify(nextCarsList, null, 2),
      ContentType: 'application/json',
      CacheControl: 'no-cache',
    })
  );

  return updatedEntry;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { plate, owner_pin, ...carData } = req.body || {};
  const cleanPlate = normalizePlate(plate);
  if (!cleanPlate) {
    return res.status(400).json({ error: '車牌不得為空' });
  }

  const bucketName = process.env.AWS_S3_BUCKET;
  const region = process.env.AWS_REGION;
  const key = `profiles/${cleanPlate}.json`;

  try {
    // 1. 檢查 S3 是否已經存在該車牌的檔案
    let existingProfile = null;
    try {
      const getCommand = new GetObjectCommand({ Bucket: bucketName, Key: key });
      const response = await s3.send(getCommand);
      const bodyString = await response.Body.transformToString();
      existingProfile = JSON.parse(bodyString);
    } catch (e) {
      // 檔案不存在代表全新註冊
    }

    // 2. 權限防護校驗（PIN 雜湊比對；舊明文驗證成功後於本次寫入自動遷移為雜湊）
    const limitKey = `pin:${clientIp(req)}:${cleanPlate}`;
    if (existingProfile && existingProfile.owner_pin) {
      if (isRateLimited(limitKey)) {
        audit('save_profile', cleanPlate, 'rate_limited');
        return res.status(429).json({ error: RATE_LIMIT_MESSAGE });
      }
      if (!verifyPin(existingProfile.owner_pin, owner_pin)) {
        recordFailure(limitKey);
        audit('save_profile', cleanPlate, 'pin_rejected');
        return res.status(403).json({ error: '密碼錯誤！此車牌已被其他車主綁定，無法覆蓋編輯。' });
      }
      clearFailures(limitKey);
    } else if (owner_pin && !/^\d{4,6}$/.test(String(owner_pin))) {
      // 新認領 / 重設後重新認領：PIN 須為 4-6 碼數字
      return res.status(400).json({ error: 'PIN 須為 4-6 碼數字' });
    }

    // 3. 若有上傳新的 Base64 大頭貼，自動轉存為 S3 圖檔；未上傳則保留舊頭像
    let finalAvatar = existingProfile ? existingProfile.avatar || '' : '';
    if (carData.avatar) {
      finalAvatar = await uploadAvatarIfBase64(carData.avatar, cleanPlate, bucketName, region);
    }

    // 4. 組裝要寫入的新資料（保留既有相簿與密碼）
    const mergedAlbums =
      Array.isArray(carData.albums) && carData.albums.length > 0
        ? carData.albums
        : existingProfile && Array.isArray(existingProfile.albums)
          ? existingProfile.albums
          : [];

    const finalPayload = {
      ...(existingProfile || {}),
      ...carData,
      plate: cleanPlate,
      // 新寫入一律存雜湊；未提供 PIN 且既有資料也無 PIN 時維持空值
      owner_pin: owner_pin ? hashPin(owner_pin) : (existingProfile ? existingProfile.owner_pin || '' : ''),
      avatar: finalAvatar,
      albums: mergedAlbums,
      updatedAt: new Date().toISOString(),
    };

    // 5. 寫入車主個人檔案 profiles/<車牌>.json
    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: JSON.stringify(finalPayload, null, 2),
        ContentType: 'application/json',
        CacheControl: 'no-cache',
      })
    );

    // 6. 同步更新首頁總目錄 cars.json（獨立 try/catch，避免影響車主主檔寫入）
    let showcaseEntry = null;
    try {
      showcaseEntry = await syncCarsIndex(finalPayload, cleanPlate, bucketName, region);
    } catch (syncErr) {
      console.error('Sync cars.json Warning:', syncErr);
    }

    audit('save_profile', cleanPlate, 'success');
    return res.status(200).json({
      success: true,
      message: '資料已安全寫入雲端並同步首頁展間',
      plate: cleanPlate,
      showcase: showcaseEntry,
    });
  } catch (error) {
    console.error('S3 Save Error:', error);
    return res.status(500).json({ error: `S3 寫入失敗: ${error.message}` });
  }
}
