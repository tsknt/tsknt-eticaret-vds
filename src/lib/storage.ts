import { supabase } from "@/integrations/supabase/client";

const BUCKET = "product-images";
const TEN_YEARS = 60 * 60 * 24 * 365 * 10;

/** Uploads an image and returns a long-lived URL to store in the database. */
export async function uploadImage(
  file: File,
  folder: "products" | "categories" | "banners" | "menus" | "store",
): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  const { data, error: signErr } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, TEN_YEARS);
  if (signErr || !data) throw signErr ?? new Error("Görsel adresi oluşturulamadı");
  return data.signedUrl;
}

/** Deletes the stored file behind a URL we created; external URLs are ignored. */
export async function deleteImageByUrl(url: string | null | undefined) {
  if (!url) return;
  const m = url.match(/\/product-images\/([^?]+)/);
  if (!m) return;
  await supabase.storage.from(BUCKET).remove([decodeURIComponent(m[1] ?? "")]);
}
