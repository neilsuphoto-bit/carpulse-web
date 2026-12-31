import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// 公開欄位白名單：永遠不回 owner_pin 或任何 PIN / 雜湊欄位。
const PUBLIC_FIELDS = [
  "plate",
  "name",
  "owner_name",
  "car_model",
  "location",
  "bio",
  "ig_handle",
  "avatar",
  "albums",
  "locked",
  "updatedAt",
];

function normalizePlate(raw) {
  return String(raw || "")
    .split("/")[0]
    .trim()
    .replace(/[\s-]+/g, "")
    .toUpperCase();
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const plate = normalizePlate(req.query?.plate);
  if (!plate || !/^[A-Z0-9]{2,10}$/.test(plate)) {
    return res.status(400).json({ error: "車牌格式不正確" });
  }

  try {
    const response = await s3.send(
      new GetObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET,
        Key: `profiles/${plate}.json`,
      })
    );
    const profile = JSON.parse(await response.Body.transformToString());

    const publicProfile = {};
    for (const field of PUBLIC_FIELDS) {
      if (profile[field] !== undefined) publicProfile[field] = profile[field];
    }
    publicProfile.plate = plate;

    res.setHeader("Cache-Control", "no-cache");
    return res.status(200).json(publicProfile);
  } catch (error) {
    const code = error?.name || error?.Code || "";
    const status = error?.$metadata?.httpStatusCode;
    if (code === "NoSuchKey" || code === "NotFound" || status === 404) {
      return res.status(404).json({ error: "此車牌尚未認領", plate });
    }
    console.error("Get Profile Error:", error);
    return res.status(500).json({ error: "讀取車主資料失敗" });
  }
}
