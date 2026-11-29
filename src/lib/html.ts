const BLOCK_TAG_RE = /<[a-z][^>]*>/i;

const DANGEROUS_TAGS =
  "script|style|iframe|object|embed|form|input|button|textarea|select|option|link|meta|base|svg|math";

const DANGEROUS_PAIRS_RE = new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, "gi");
const DANGEROUS_SINGLE_RE = new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*\\/?>`, "gi");

const SAFE_STYLE_KEYS = new Set([
  "color",
  "background-color",
  "text-align",
  "font-weight",
  "font-style",
  "text-decoration",
  "text-decoration-line",
  "font-size",
]);

export function looksLikeHtml(value: string): boolean {
  return BLOCK_TAG_RE.test(value);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeStyle(css: string): string {
  const declarations = css
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/url\s*\(|expression\s*\(|javascript\s*:|behavior\s*:/i.test(part))
    .map((part) => {
      const idx = part.indexOf(":");
      if (idx === -1) return null;
      const key = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!SAFE_STYLE_KEYS.has(key) || !val) return null;
      return `${key}: ${val}`;
    })
    .filter((part): part is string => !!part);
  return declarations.length ? ` style="${declarations.join("; ")}"` : "";
}

/**
 * Removes scripts, event handlers and other unsafe markup while keeping the
 * formatting tags produced by the rich text editor. Deterministic on both the
 * server and the client so SSR and hydration agree.
 */
export function sanitizeHtml(input: string): string {
  if (!input) return "";
  let html = input;
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  html = html.replace(DANGEROUS_PAIRS_RE, "");
  html = html.replace(DANGEROUS_SINGLE_RE, "");
  html = html.replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, "");
  html = html.replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, "");
  html = html.replace(/\s+on[a-z]+\s*=\s*[^\s>]+/gi, "");
  html = html.replace(/\s+srcdoc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  html = html.replace(
    /(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data):[^"']*\2/gi,
    '$1="#"',
  );
  html = html.replace(/\s+style\s*=\s*"([^"]*)"/gi, (_m, css: string) => sanitizeStyle(css));
  html = html.replace(/\s+style\s*=\s*'([^']*)'/gi, (_m, css: string) => sanitizeStyle(css));
  return html.trim();
}

/**
 * Turns a stored description into renderable HTML. Rich (HTML) content is
 * sanitized; legacy plain text keeps its line breaks by becoming paragraphs.
 */
export function descriptionToHtml(raw: string | null | undefined): string {
  if (!raw) return "";
  const text = raw.replace(/\r\n/g, "\n").trim();
  if (!text) return "";
  if (looksLikeHtml(text)) return sanitizeHtml(text);
  return text
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br />")}</p>`)
    .join("");
}

/** Normalizes stored content for editing: legacy plain text becomes paragraphs. */
export function editableContent(raw: string | null | undefined): string {
  if (!raw) return "";
  return looksLikeHtml(raw) ? raw : descriptionToHtml(raw);
}
