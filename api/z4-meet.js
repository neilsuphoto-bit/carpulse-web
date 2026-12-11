/**
 * =============================================================================
 * THECARFOLIO 車閣｜2027 全台 BMW Z4 & Z3 年度大會師
 * Vercel Serverless Function 後端 API (api/z4-meet.js)
 * -----------------------------------------------------------------------------
 * 技術架構：Node.js 18+ 原生 fetch（零額外套件依賴）＋ Airtable REST API
 * 防護機制：
 *   1. 內建雙層快取（伺服器記憶體 10 秒快取 + Vercel Edge CDN 快取），
 *      即使 300 位 LINE 群組車友同時點開網頁，也不會觸發 Airtable 每秒 5 次限流 (429)。
 *   2. 一車牌一票 Upsert 防灌票：以標準化車牌查詢 Airtable，已存在則自動覆蓋更新。
 *   3. 個資隔離：贊助商手機號碼僅寫入 Airtable 後台，GET/POST 回傳前端時嚴格剔除。
 *   4. 伺服器端二次驗證：檢查投票截止時間、車牌格式、手機格式與防公式注入。
 * =============================================================================
 */

// 投票截止時間（2026 年 12 月 31 日 23:59:59 台灣時間）
const DEADLINE_ISO = '2026-12-31T23:59:59+08:00';

// 預設 Airtable 三張資料表名稱（也可透過 Vercel 環境變數覆寫）
const TABLES = {
  votes: process.env.AIRTABLE_TABLE_VOTES || 'Z4_Votes',
  venues: process.env.AIRTABLE_TABLE_VENUES || 'Z4_Venues',
  sponsors: process.env.AIRTABLE_TABLE_SPONSORS || 'Z4_Sponsors'
};

// 合法選項白名單（防止惡意請求塞入無效值）
const VALID_GENERATIONS = new Set(['Z3', 'E85', 'E86', 'E89', 'G29']);
const VALID_DRIVE_MODES = new Set(['z_car', 'family_car']);
const VALID_MONTHS = new Set([
  '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06',
  '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'
]);
const MAX_MONTH_SELECTIONS = 3;
const VALID_REGIONS = new Set(['北部', '中部', '南部']);
const VALID_SPONSOR_AMOUNTS = new Set([1000, 3000, 5000, 10000, 20000]);

// Serverless 熱啟動記憶體快取（降低對 Airtable 的即時讀取頻率）
const CACHE_TTL_MS = 10 * 1000;
let memoryCache = {
  data: null,
  expiresAt: 0
};

/**
 * 取得台灣時區格式化時間字串（方便在 Airtable 檢視登記時間）
 */
function getTaiwanTimestamp() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date());
}

/**
 * 標準化並驗證台灣車牌（僅允許 4～7 碼英數字，且同時含英文與數字）
 * 此嚴格正規表達式同時杜絕 Airtable filterByFormula 公式注入攻擊
 */
function normalizePlate(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isValidTaiwanPlate(plate) {
  return /^[A-Z0-9]{4,7}$/.test(plate) && /[A-Z]/.test(plate) && /[0-9]/.test(plate);
}

/**
 * 清理並驗證台灣手機號碼（09 開頭共 10 碼）
 */
function normalizePhone(raw) {
  return String(raw || '').replace(/[^0-9]/g, '');
}

function isValidTaiwanMobile(phone) {
  return /^09\d{8}$/.test(phone);
}

/**
 * 基礎文字裁切與清理，避免塞入過長垃圾字串
 */
function sanitizeText(raw, maxLen = 60) {
  return String(raw || '').trim().slice(0, maxLen);
}

/**
 * 封裝 Airtable REST API 請求
 */
async function airtableRequest(tableName, path = '', options = {}) {
  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    throw new Error('伺服器尚未設定 AIRTABLE_API_KEY 或 AIRTABLE_BASE_ID 環境變數');
  }

  const encodedTable = encodeURIComponent(tableName);
  const url = `https://api.airtable.com/v0/${baseId}/${encodedTable}${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const json = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errMsg = json?.error?.message || json?.error || `HTTP ${response.status}`;
    const err = new Error(`Airtable [${tableName}] 錯誤：${errMsg}`);
    err.statusCode = response.status;
    throw err;
  }

  return json;
}

/**
 * 讀取整張 Airtable 資料表（自動處理超過 100 筆時的 offset 分頁）
 */
async function fetchAllRecords(tableName) {
  let records = [];
  let offset = null;

  do {
    const query = offset ? `?pageSize=100&offset=${encodeURIComponent(offset)}` : '?pageSize=100';
    const data = await airtableRequest(tableName, query, { method: 'GET' });
    if (Array.isArray(data.records)) {
      records = records.concat(data.records);
    }
    offset = data.offset || null;
  } while (offset);

  return records;
}

/**
 * 依指定欄位精準查詢單筆紀錄（供車牌防灌票 Upsert 使用）
 * 注意：呼叫前 value 必須已通過嚴格格式白名單驗證
 */
async function findRecordByField(tableName, fieldName, safeValue) {
  const formula = `{${fieldName}}='${safeValue}'`;
  const query = `?maxRecords=1&filterByFormula=${encodeURIComponent(formula)}`;
  const data = await airtableRequest(tableName, query, { method: 'GET' });
  return Array.isArray(data.records) && data.records.length > 0 ? data.records[0] : null;
}

/**
 * 彙整三張資料表並轉換為前端所需格式（嚴格過濾隱私欄位）
 */
async function getAggregatedState(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && memoryCache.data && now < memoryCache.expiresAt) {
    return memoryCache.data;
  }

  const [voteRecords, sponsorRecords, venueRecords] = await Promise.all([
    fetchAllRecords(TABLES.votes),
    fetchAllRecords(TABLES.sponsors),
    fetchAllRecords(TABLES.venues)
  ]);

  // 1. 整理車友投票資料
  const votes = voteRecords
    .map(rec => {
      const f = rec.fields || {};
      // 同時相容 Airtable「單行文字（逗號分隔）」與「多選欄位（陣列）」兩種設定
      let monthsArr = [];
      if (Array.isArray(f.Months)) {
        monthsArr = f.Months;
      } else if (typeof f.Months === 'string' && f.Months.trim()) {
        monthsArr = f.Months.split(',').map(s => s.trim()).filter(Boolean);
      }

      return {
        plate: normalizePlate(f.Plate),
        lineName: sanitizeText(f.LineName, 30),
        generation: sanitizeText(f.Generation, 10),
        driveMode: f.DriveMode === 'family_car' ? 'family_car' : 'z_car',
        guests: Math.min(6, Math.max(1, Number(f.Guests) || 1)),
        months: monthsArr.filter(m => VALID_MONTHS.has(m)),
        region: sanitizeText(f.Region, 10),
        isSponsor: Boolean(f.IsSponsor)
      };
    })
    .filter(v => v.plate);

  // 2. 整理贊助夥伴名單（⚠️ 絕對不回傳 Phone 欄位，保護贊助商個資）
  const sponsors = sponsorRecords
    .map(rec => {
      const f = rec.fields || {};
      return {
        company: sanitizeText(f.Company, 40),
        contactName: sanitizeText(f.ContactName, 20),
        amount: Number(f.Amount) || 0,
        linkedPlate: sanitizeText(f.LinkedPlate, 12) || '無'
      };
    })
    .filter(s => s.company && s.amount > 0);

  // 3. 整理車主推薦場地（依建立時間新到舊排序）
  const venues = venueRecords
    .sort((a, b) => new Date(b.createdTime || 0) - new Date(a.createdTime || 0))
    .map(rec => {
      const f = rec.fields || {};
      return {
        region: sanitizeText(f.Region, 10),
        name: sanitizeText(f.Name, 40),
        note: sanitizeText(f.Note, 120),
        author: sanitizeText(f.Author, 24) || '熱心 Z 車友'
      };
    })
    .filter(v => v.name && VALID_REGIONS.has(v.region));

  const aggregated = { votes, sponsors, venues };
  memoryCache = {
    data: aggregated,
    expiresAt: now + CACHE_TTL_MS
  };

  return aggregated;
}

/**
 * 處理「車友投票與抽獎登記」（含車牌 Upsert、選填車友贊助、選填場地推薦）
 */
async function handleVoteAction(body) {
  // 檢查是否已超過投票截止時間
  if (Date.now() > new Date(DEADLINE_ISO).getTime()) {
    const err = new Error('投票與抽獎登記已於 2026/12/31 23:59 截止。');
    err.statusCode = 403;
    throw err;
  }

  const plate = normalizePlate(body.plate);
  const lineName = sanitizeText(body.lineName, 24);
  const generation = sanitizeText(body.generation, 10);
  const driveMode = VALID_DRIVE_MODES.has(body.driveMode) ? body.driveMode : 'z_car';
  const guests = Math.min(6, Math.max(1, parseInt(body.guests, 10) || 1));
  const months = Array.isArray(body.months)
    ? [...new Set(body.months.filter(m => VALID_MONTHS.has(m)))]
    : [];
  const region = sanitizeText(body.region, 10);
  const isSponsor = Boolean(body.isSponsor);

  if (!isValidTaiwanPlate(plate)) {
    const err = new Error('車牌格式不正確，請輸入 4～7 碼台灣車牌英數字組合。');
    err.statusCode = 400;
    throw err;
  }
  if (!lineName) {
    const err = new Error('請填寫您的 LINE 群組暱稱。');
    err.statusCode = 400;
    throw err;
  }
  if (!VALID_GENERATIONS.has(generation)) {
    const err = new Error('請選擇有效的 BMW Z 系列世代車型。');
    err.statusCode = 400;
    throw err;
  }
  if (months.length === 0) {
    const err = new Error('請至少勾選一個 2027 年可配合月份。');
    err.statusCode = 400;
    throw err;
  }
  if (months.length > MAX_MONTH_SELECTIONS) {
    const err = new Error(`2027 年月份複選最多只能選擇 ${MAX_MONTH_SELECTIONS} 個月。`);
    err.statusCode = 400;
    throw err;
  }
  if (!VALID_REGIONS.has(region)) {
    const err = new Error('請選擇北部、中部或南部地點。');
    err.statusCode = 400;
    throw err;
  }

  // 若開啟車友加碼贊助，先完成驗證再寫入資料庫
  let cleanSponsor = null;
  if (isSponsor && body.sponsorData) {
    const company = sanitizeText(body.sponsorData.company, 40);
    const contactName = sanitizeText(body.sponsorData.contactName, 20);
    const phone = normalizePhone(body.sponsorData.phone);
    const amount = Number(body.sponsorData.amount);

    if (!company || !contactName) {
      const err = new Error('請完整填寫贊助署名與聯絡人姓名。');
      err.statusCode = 400;
      throw err;
    }
    if (!isValidTaiwanMobile(phone)) {
      const err = new Error('贊助聯絡手機格式錯誤，請輸入 09 開頭 10 碼數字。');
      err.statusCode = 400;
      throw err;
    }
    if (!VALID_SPONSOR_AMOUNTS.has(amount)) {
      const err = new Error('請選擇有效的贊助金額級距。');
      err.statusCode = 400;
      throw err;
    }
    cleanSponsor = { company, contactName, phone, amount, linkedPlate: plate };
  }

  const timestamp = getTaiwanTimestamp();
  const voteFields = {
    Plate: plate,
    LineName: lineName,
    Generation: generation,
    DriveMode: driveMode,
    Guests: guests,
    Months: months.join(', '),
    Region: region,
    IsSponsor: isSponsor,
    UpdatedAt: timestamp
  };

  // Upsert 邏輯：檢查車牌是否已存在，存在則 PATCH 覆蓋更新，否則 POST 新增
  const existingVote = await findRecordByField(TABLES.votes, 'Plate', plate);
  if (existingVote) {
    await airtableRequest(TABLES.votes, `/${existingVote.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields: voteFields, typecast: true })
    });
  } else {
    await airtableRequest(TABLES.votes, '', {
      method: 'POST',
      body: JSON.stringify({ fields: voteFields, typecast: true })
    });
  }

  // 若同步登記贊助意向，依車牌 Upsert 至贊助表
  if (cleanSponsor) {
    const sponsorFields = {
      Company: cleanSponsor.company,
      ContactName: cleanSponsor.contactName,
      Phone: cleanSponsor.phone,
      Amount: cleanSponsor.amount,
      LinkedPlate: cleanSponsor.linkedPlate,
      UpdatedAt: timestamp
    };
    const existingSponsor = await findRecordByField(TABLES.sponsors, 'LinkedPlate', plate);
    if (existingSponsor) {
      await airtableRequest(TABLES.sponsors, `/${existingSponsor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ fields: sponsorFields, typecast: true })
      });
    } else {
      await airtableRequest(TABLES.sponsors, '', {
        method: 'POST',
        body: JSON.stringify({ fields: sponsorFields, typecast: true })
      });
    }
  }

  // 若車友順手推薦了聚會場地，寫入場地推薦表
  if (body.venueRecommendation && sanitizeText(body.venueRecommendation.name, 40)) {
    const vRegion = VALID_REGIONS.has(body.venueRecommendation.region)
      ? body.venueRecommendation.region
      : region;
    await airtableRequest(TABLES.venues, '', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          Name: sanitizeText(body.venueRecommendation.name, 40),
          Region: vRegion,
          Note: sanitizeText(body.venueRecommendation.note, 120),
          Author: lineName,
          CreatedAt: timestamp
        },
        typecast: true
      })
    });
  }
}

/**
 * 處理「純贊助商意向登記（免投票）」
 */
async function handlePureSponsorAction(body) {
  const company = sanitizeText(body.company, 40);
  const contactName = sanitizeText(body.contactName, 20);
  const phone = normalizePhone(body.phone);
  const amount = Number(body.amount);

  if (!company || !contactName) {
    const err = new Error('請填寫公司／品牌署名與聯絡人姓名。');
    err.statusCode = 400;
    throw err;
  }
  if (!isValidTaiwanMobile(phone)) {
    const err = new Error('請輸入正確的台灣手機號碼（09 開頭 10 碼）。');
    err.statusCode = 400;
    throw err;
  }
  if (!VALID_SPONSOR_AMOUNTS.has(amount)) {
    const err = new Error('請選擇有效的現金贊助級距。');
    err.statusCode = 400;
    throw err;
  }

  await airtableRequest(TABLES.sponsors, '', {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        Company: company,
        ContactName: contactName,
        Phone: phone,
        Amount: amount,
        LinkedPlate: '無',
        UpdatedAt: getTaiwanTimestamp()
      },
      typecast: true
    })
  });
}

/**
 * 處理「獨立推薦北／中／南車聚場地（免投票）」
 */
async function handlePureVenueAction(body) {
  const region = sanitizeText(body.region, 10);
  const name = sanitizeText(body.name, 40);
  const note = sanitizeText(body.note, 120);
  const author = sanitizeText(body.author, 24) || '熱心 Z 車友';

  if (!VALID_REGIONS.has(region)) {
    const err = new Error('請選擇場地所在區域（北部、中部或南部）。');
    err.statusCode = 400;
    throw err;
  }
  if (!name) {
    const err = new Error('請輸入推薦場地、莊園或餐廳名稱。');
    err.statusCode = 400;
    throw err;
  }

  await airtableRequest(TABLES.venues, '', {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        Name: name,
        Region: region,
        Note: note,
        Author: author,
        CreatedAt: getTaiwanTimestamp()
      },
      typecast: true
    })
  });
}

/**
 * Vercel Serverless Function 主進入點
 */
export default async function handler(req, res) {
  // 基本 CORS 標頭設定
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    // -------------------------------------------------------------------------
    // GET /api/z4-meet：取得即時戰況、場地口袋名單與贊助榮譽牆
    // -------------------------------------------------------------------------
    if (req.method === 'GET') {
      const forceFresh = req.query?.refresh === '1';
      const state = await getAggregatedState(forceFresh);

      if (forceFresh) {
        res.setHeader('Cache-Control', 'no-store');
      } else {
        // Vercel Edge 邊緣快取 10 秒，並於背景平滑更新 30 秒，輕鬆抗 300 人同時湧入
        res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
      }

      return res.status(200).json({ ok: true, ...state });
    }

    // -------------------------------------------------------------------------
    // POST /api/z4-meet：處理車友投票 / 純贊助 / 場地推薦寫入
    // -------------------------------------------------------------------------
    if (req.method === 'POST') {
      res.setHeader('Cache-Control', 'no-store');

      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const actionType = body.type;

      if (actionType === 'vote') {
        await handleVoteAction(body);
      } else if (actionType === 'sponsor') {
        await handlePureSponsorAction(body);
      } else if (actionType === 'venue') {
        await handlePureVenueAction(body);
      } else {
        return res.status(400).json({ ok: false, error: '無效的請求類型 (type)' });
      }

      // 寫入完成後立即清除快取並拉取最新真實數據回傳前端
      memoryCache.expiresAt = 0;
      const freshState = await getAggregatedState(true);
      return res.status(200).json({ ok: true, ...freshState });
    }

    return res.status(405).json({ ok: false, error: '不支援的 HTTP 方法' });
  } catch (err) {
    console.error('[api/z4-meet] Error:', err);
    const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;
    return res.status(status).json({
      ok: false,
      error: err.message || '伺服器處理失敗，請稍後再試。'
    });
  }
}
