const PRIVATE_HOST =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd])/i;

/** Rejects non-http(s) and private/loopback hosts so server-side feed downloads cannot hit internal services. */
export function assertPublicFeedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Geçersiz tedarikçi adresi");
  }
  if (!/^https?:$/.test(url.protocol) || PRIVATE_HOST.test(url.hostname))
    throw new Error("Bu adres kullanılamaz");
  return url;
}

/** Downloads a supplier XML/CSV feed server-side (bypasses CORS) with SSRF guards and no file size limit for streaming feeds. */
export async function fetchPublicFeed(raw: string): Promise<{ text: string; contentType: string }> {
  const url = assertPublicFeedUrl(raw);
  const res = await fetch(url.toString(), { headers: { "user-agent": "MagazamFeedBot/1.0" } });
  if (!res.ok) throw new Error(`Tedarikçi linki yanıt vermedi (HTTP ${res.status})`);
  assertPublicFeedUrl(res.url || url.toString());
  const text = await res.text();
  return { text, contentType: res.headers.get("content-type") ?? "" };
}
