const { createClient } = require("@supabase/supabase-js");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function main() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Storage is not configured");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = "profile-images";
  const created = await client.storage.createBucket(bucket, {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  });
  if (created.error && !/already exists/i.test(created.error.message)) throw created.error;

  for (const folder of ["member", "trainer"]) {
    const path = `${folder}/.keep.png`;
    const uploaded = await client.storage.from(bucket).upload(path, png, {
      contentType: "image/png",
      upsert: true,
    });
    if (uploaded.error) throw uploaded.error;
  }

  const listed = await client.storage.from(bucket).list("", { limit: 20 });
  if (listed.error) throw listed.error;
  const names = (listed.data || []).map((item) => item.name).sort();
  if (!names.includes("member") || !names.includes("trainer")) {
    throw new Error(`Expected member and trainer folders, found ${names.join(", ") || "none"}`);
  }
  console.log(`profile-images folders: ${names.join(", ")}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
