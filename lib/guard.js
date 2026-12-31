// Best-effort 限流與稽核（serverless 記憶體內，冷啟動會重置；
// 目的是擋住單一來源的 PIN / 管理金鑰猜測，不是分散式防護）。
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map(); // key -> number[] (timestamps)

function prune(key, now) {
  const arr = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length) failures.set(key, arr);
  else failures.delete(key);
  return arr;
}

export function clientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  const real = req.headers?.["x-real-ip"];
  if (typeof real === "string" && real.trim()) return real.trim();
  return req.socket?.remoteAddress || "unknown";
}

export function isRateLimited(key) {
  return prune(key, Date.now()).length >= MAX_FAILURES;
}

export function recordFailure(key) {
  const now = Date.now();
  const arr = prune(key, now);
  arr.push(now);
  failures.set(key, arr);
  return arr.length;
}

export function clearFailures(key) {
  failures.delete(key);
}

export const RATE_LIMIT_MESSAGE = "嘗試次數過多，請 10 分鐘後再試。";

// 結構化稽核日誌：只記時間/動作/車牌/結果，絕不記錄 PIN 或金鑰值。
export function audit(action, plate, result) {
  console.log(
    JSON.stringify({
      type: "audit",
      ts: new Date().toISOString(),
      action,
      plate: plate || null,
      result,
    })
  );
}
