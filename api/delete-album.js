import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { hashPin, needsPinMigration, verifyPin } from "../lib/pin.js";
import { audit, clearFailures, clientIp, isRateLimited, recordFailure, RATE_LIMIT_MESSAGE } from "../lib/guard.js";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

/**
 * 標準化車牌格式（去除空白與橫線並轉大寫，與 save-profile.js / upload-photos.js 一致）
 */
function normalizePlate(raw) {
  return String(raw || '')
    .split('/')[0]
    .trim()
    .replace(/[\s-]+/g, '')
    .toUpperCase();
}

/**
 * 將相對路徑轉為完整的 S3 公開網址，確保 cars.json 封面連結不會破圖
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
 * 刪除相簿後，重新從「剩餘相簿」或「車主頭像」挑選新的首頁封面
 * 避免首頁繼續殘留已經被車主刪掉的舊相簿照片
 */
function pickRemainingCover(profile, plate, bucketName, region) {
  const albums = Array.isArray(profile.albums) ? profile.albums : [];
  for (const album of albums) {
    if (album && Array.isArray(album.photos) && album.photos.length > 0 && album.photos[0]) {
      return toFullS3Url(album.photos[0], plate, bucketName, region);
    }
    if (album && album.cover) {
      return toFullS3Url(album.cover, plate, bucketName, region);
    }
  }

  // 若已無任何個人相簿，自動退回使用車主大頭貼
  if (profile.avatar) {
    return toFullS3Url(profile.avatar, plate, bucketName, region);
  }

  return '';
}

/**
 * 同步更新 S3 根目錄的 cars.json（原地更新該車牌封面，不因刪除動作把車主推上第一名）
 */
async function syncCarsIndexAfterDelete(profile, plate, bucketName, region) {
  const indexKey = 'cars.json';
  let carsList = [];

  // 1. 讀取現有的 cars.json
  try {
    const getRes = await s3.send(new GetObjectCommand({ Bucket: bucketName, Key: indexKey }));
    const rawText = await getRes.Body.transformToString();
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return null;
    carsList = parsed;
  } catch (e) {
    // 若 S3 尚未有 cars.json，刪除相簿時不需要主動新建
    return null;
  }

  // 2. 尋找該車牌在清單中的原本位置
  const targetIdx = carsList.findIndex((item) => normalizePlate(item?.plate) === plate);
  if (targetIdx === -1) return null;

  const existingEntry = carsList[targetIdx];
  const nextCover = pickRemainingCover(profile, plate, bucketName, region);

  const displayName =
    (profile.car_model && profile.car_model.trim()) ||
    (profile.name ? String(profile.name).replace(new RegExp(`^${plate}\\s*//\\s*`, 'i'), '').trim() : '') ||
    existingEntry.name ||
    '';

  // 3. 原地更新封面與中繼資料（嚴格不寫入 owner_pin）
  const updatedEntry = {
    ...existingEntry,
    plate,
    name: displayName,
    cover: nextCover,
    location: profile.location || existingEntry.location || '',
    updatedAt: new Date().toISOString(),
  };

  carsList[targetIdx] = updatedEntry;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: indexKey,
      Body: JSON.stringify(carsList, null, 2),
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

  const { plate, owner_pin, albumIndex } = req.body || {};
  const cleanPlate = normalizePlate(plate);
  const idx = Number(albumIndex);

  // 1. 檢查必要參數與索引合法性
  if (!cleanPlate || !owner_pin || !Number.isInteger(idx) || idx < 0) {
    return res.status(400).json({ error: '缺少必要參數或相簿索引無效' });
  }

  const bucketName = process.env.AWS_S3_BUCKET;
  const region = process.env.AWS_REGION;
  const profileKey = `profiles/${cleanPlate}.json`;

  try {
    // 2. 讀取 S3 上的車主資料
    let existingProfile;
    try {
      const getCommand = new GetObjectCommand({ Bucket: bucketName, Key: profileKey });
      const response = await s3.send(getCommand);
      existingProfile = JSON.parse(await response.Body.transformToString());
    } catch (e) {
      return res.status(404).json({ error: '找不到該車牌的檔案' });
    }

    // 3. 嚴格校驗密碼（雜湊比對，舊明文成功後自動遷移）
    const limitKey = `pin:${clientIp(req)}:${cleanPlate}`;
    if (isRateLimited(limitKey)) {
      audit('delete_album', cleanPlate, 'rate_limited');
      return res.status(429).json({ error: RATE_LIMIT_MESSAGE });
    }
    if (!verifyPin(existingProfile.owner_pin, owner_pin)) {
      recordFailure(limitKey);
      audit('delete_album', cleanPlate, 'pin_rejected');
      return res.status(403).json({ error: '密碼錯誤！您無權刪除此相簿。' });
    }
    clearFailures(limitKey);
    if (needsPinMigration(existingProfile.owner_pin)) {
      existingProfile.owner_pin = hashPin(owner_pin);
    }

    // 4. 確保相簿存在並將其從陣列中切除
    if (!Array.isArray(existingProfile.albums) || !existingProfile.albums[idx]) {
      return res.status(404).json({ error: '找不到指定的相簿' });
    }
    existingProfile.albums.splice(idx, 1);
    existingProfile.updatedAt = new Date().toISOString();

    // 5. 覆蓋更新個人檔案回 S3
    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: profileKey,
        Body: JSON.stringify(existingProfile, null, 2),
        ContentType: 'application/json',
        CacheControl: 'no-cache',
      })
    );

    // 6. 同步更新首頁 cars.json 封面（獨立保護，不影響刪除成功結果）
    let showcaseEntry = null;
    try {
      showcaseEntry = await syncCarsIndexAfterDelete(
        existingProfile,
        cleanPlate,
        bucketName,
        region
      );
    } catch (syncErr) {
      console.error('Sync cars.json Warning:', syncErr);
    }

    audit('delete_album', cleanPlate, 'success');
    return res.status(200).json({
      success: true,
      message: '相簿已成功刪除並同步首頁封面',
      showcase: showcaseEntry,
    });
  } catch (error) {
    console.error('Delete Album Error:', error);
    return res.status(500).json({ error: `系統處理失敗: ${error.message}` });
  }
}
