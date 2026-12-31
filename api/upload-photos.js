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
 * 標準化車牌格式（去除空白與橫線並轉大寫，與 save-profile.js 保持一致）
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
 * 自動同步更新 S3 根目錄的 cars.json
 * 只要車主上傳新相簿，立即以新上傳的愛車照作為首頁封面並置頂曝光
 */
async function syncCarsIndex(profile, plate, bucketName, region, preferredCoverPath = '') {
  const indexKey = 'cars.json';
  let carsList = [];

  // 1. 讀取現有的 cars.json（若尚未建立則從空陣列開始）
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

  // 2. 移除該車牌舊的排序位置，並保留其原本資料作為備援
  const existingEntry = carsList.find((item) => normalizePlate(item?.plate) === plate) || null;
  const filteredList = carsList.filter((item) => normalizePlate(item?.plate) !== plate);

  // 3. 決定首頁封面（優先使用剛剛新上傳的第一張車照）
  let coverUrl = '';
  if (preferredCoverPath) {
    coverUrl = toFullS3Url(preferredCoverPath, plate, bucketName, region);
  } else if (profile.avatar) {
    coverUrl = toFullS3Url(profile.avatar, plate, bucketName, region);
  } else if (existingEntry && existingEntry.cover) {
    coverUrl = existingEntry.cover;
  }

  // 4. 決定首頁顯示車型（嚴格不寫入 owner_pin 等私密欄位）
  const displayName =
    (profile.car_model && profile.car_model.trim()) ||
    (profile.name ? String(profile.name).replace(new RegExp(`^${plate}\\s*//\\s*`, 'i'), '').trim() : '') ||
    (existingEntry && existingEntry.name) ||
    '';

  const updatedEntry = {
    plate,
    name: displayName,
    cover: coverUrl,
    location: profile.location || (existingEntry && existingEntry.location) || '',
    updatedAt: new Date().toISOString(),
  };

  // 5. 最新上傳照片的愛車自動置頂於首頁第一格（保留最新 80 台）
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
  // 只允許 POST 請求
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { plate, owner_pin, albumTitle, photos } = req.body || {};
  const cleanPlate = normalizePlate(plate);

  // 1. 檢查必要參數
  if (!cleanPlate || !owner_pin || !albumTitle || !Array.isArray(photos) || photos.length === 0) {
    return res.status(400).json({ error: '缺少必要參數 (車牌、密碼、相簿名稱或照片)' });
  }

  const bucketName = process.env.AWS_S3_BUCKET;
  const region = process.env.AWS_REGION;
  const profileKey = `profiles/${cleanPlate}.json`;

  try {
    // 2. 去 S3 抓取該車主現有的 profile.json
    let existingProfile;
    try {
      const getCommand = new GetObjectCommand({ Bucket: bucketName, Key: profileKey });
      const response = await s3.send(getCommand);
      const bodyString = await response.Body.transformToString();
      existingProfile = JSON.parse(bodyString);
    } catch (e) {
      return res.status(404).json({ error: '找不到該車牌的檔案，請先註冊車主名片' });
    }

    // 3. 嚴格校驗車主 PIN 碼 (防覆蓋/防惡意上傳核心；雜湊比對，舊明文成功後自動遷移)
    const limitKey = `pin:${clientIp(req)}:${cleanPlate}`;
    if (isRateLimited(limitKey)) {
      audit('upload_photos', cleanPlate, 'rate_limited');
      return res.status(429).json({ error: RATE_LIMIT_MESSAGE });
    }
    if (!verifyPin(existingProfile.owner_pin, owner_pin)) {
      recordFailure(limitKey);
      audit('upload_photos', cleanPlate, 'pin_rejected');
      return res.status(403).json({ error: '車主管理密碼錯誤，拒絕上傳！' });
    }
    clearFailures(limitKey);
    if (needsPinMigration(existingProfile.owner_pin)) {
      existingProfile.owner_pin = hashPin(owner_pin);
    }

    // 4. 解析 Base64 照片並上傳至 S3 專屬資料夾
    const uploadedPaths = [];
    const batchTimestamp = Date.now();

    for (let i = 0; i < photos.length; i++) {
      const base64Data = photos[i];
      if (!base64Data || typeof base64Data !== 'string') continue;

      // 辨識圖片格式，支援 jpg / png / webp（預設為 image/jpeg）
      const mimeMatch = base64Data.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
      const cleanBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');

      // 用時間戳與索引命名，確保檔名不重複
      const filename = `${batchTimestamp}-${i}.${ext}`;
      const s3Key = `${cleanPlate}/${filename}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: s3Key,
          Body: buffer,
          ContentType: mimeType,
        })
      );

      uploadedPaths.push(filename);
    }

    if (uploadedPaths.length === 0) {
      return res.status(400).json({ error: '未收到有效的照片資料' });
    }

    // 5. 將新相簿置頂插入 (unshift) 到 albums 陣列最前面，上傳完立刻就會顯示這組新照片
    if (!Array.isArray(existingProfile.albums)) {
      existingProfile.albums = [];
    }

    existingProfile.albums.unshift({
      title: albumTitle.trim(),
      cover: uploadedPaths[0], // 第一張當相簿封面
      photos: uploadedPaths,
      isUgc: true,
      createdAt: new Date().toISOString(),
    });
    existingProfile.updatedAt = new Date().toISOString();

    // 6. 將更新後的個人 JSON 寫回 S3
    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: profileKey,
        Body: JSON.stringify(existingProfile, null, 2),
        ContentType: 'application/json',
        CacheControl: 'no-cache',
      })
    );

    // 7. 自動同步首頁總目錄 cars.json（拿剛上傳的新照當首頁封面並置頂，獨立保護不影響主上傳）
    let showcaseEntry = null;
    try {
      showcaseEntry = await syncCarsIndex(
        existingProfile,
        cleanPlate,
        bucketName,
        region,
        uploadedPaths[0]
      );
    } catch (syncErr) {
      console.error('Sync cars.json Warning:', syncErr);
    }

    audit('upload_photos', cleanPlate, 'success');
    return res.status(200).json({
      success: true,
      message: '相簿上傳成功並已同步至首頁展間',
      showcase: showcaseEntry,
    });
  } catch (error) {
    console.error('UGC Upload API Error:', error);
    return res.status(500).json({ error: `系統處理失敗: ${error.message}` });
  }
}
