export type VariantAttributes = Record<string, string>;

export type VariantMeta = {
  attributes: VariantAttributes;
  compare_at_price: number | null;
  is_active: boolean;
  image_url: string | null;
  color_hex: string | null;
};

export type AttributeGroup = { key: string; values: string[] };

const META_PREFIX = "vmeta:";
const COLOR_KEY_PATTERN = /^(renk|color|colour)$/i;

export function isColorKey(key: string): boolean {
  return COLOR_KEY_PATTERN.test(key.trim());
}

export function encodeVariantMeta(meta: VariantMeta): string {
  return META_PREFIX + JSON.stringify(meta);
}

export function isEncodedVariantMeta(raw: string | null | undefined): boolean {
  return typeof raw === "string" && raw.startsWith(META_PREFIX);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toPrice(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizeAttributes(raw: unknown): VariantAttributes {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: VariantAttributes = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const k = text(key);
    const v = text(value);
    if (k && v) out[k] = v;
  }
  return out;
}

export function decodeVariantMeta(raw: string | null | undefined): VariantMeta | null {
  if (!isEncodedVariantMeta(raw)) return null;
  try {
    const parsed = JSON.parse(raw!.slice(META_PREFIX.length)) as Partial<VariantMeta>;
    return {
      attributes: normalizeAttributes(parsed.attributes),
      compare_at_price: toPrice(parsed.compare_at_price),
      is_active: parsed.is_active !== false,
      image_url: text(parsed.image_url) || null,
      color_hex: text(parsed.color_hex) || null,
    };
  } catch {
    return null;
  }
}

/** Rebuild attributes for variants saved before the matrix model (colour/option columns only). */
export function legacyAttributes(
  colorName: string | null | undefined,
  size: string | null | undefined,
  optionLabel: string,
): VariantAttributes {
  const label = optionLabel.trim() || "Seçenek";
  const attrs: VariantAttributes = {};
  const color = text(colorName);
  const option = text(size);
  if (color) attrs[isColorKey(label) ? label : "Renk"] = color;
  if (option && option !== color) attrs[label] = option;
  return attrs;
}

/** Map a structured combination back to the legacy colour/option columns so DB order labels stay readable. */
export function attributesToLegacy(attributes: VariantAttributes): { color_name: string; size: string } {
  const entries = Object.entries(attributes).filter(([, value]) => value.trim());
  if (!entries.length) return { color_name: "", size: "" };
  const colorIndex = entries.findIndex(([key]) => isColorKey(key));
  const colorEntry = colorIndex >= 0 ? entries[colorIndex] : null;
  const color_name = colorEntry ? colorEntry[1] : "";
  const rest = entries.filter((_, index) => index !== colorIndex).map(([, value]) => value);
  return { color_name, size: rest.join(" / ") };
}

export function buildAttributeGroups(attributesList: VariantAttributes[]): AttributeGroup[] {
  const order: string[] = [];
  const map = new Map<string, Set<string>>();
  for (const attributes of attributesList) {
    for (const [key, value] of Object.entries(attributes)) {
      const k = key.trim();
      const v = value.trim();
      if (!k || !v) continue;
      if (!map.has(k)) {
        map.set(k, new Set());
        order.push(k);
      }
      map.get(k)!.add(v);
    }
  }
  return order.map((key) => ({ key, values: [...map.get(key)!] }));
}

export function splitAttributeValues(input: string): string[] {
  return [...new Set(input.split(/[,\n;]+/).map((value) => value.trim()).filter(Boolean))];
}

export function attributeCombinations(groups: AttributeGroup[]): VariantAttributes[] {
  const active = groups
    .map((group) => ({ key: group.key.trim(), values: group.values.map((value) => value.trim()).filter(Boolean) }))
    .filter((group) => group.key && group.values.length);
  if (!active.length) return [];
  return active.reduce<VariantAttributes[]>((acc, group) => {
    if (!acc.length) return group.values.map((value) => ({ [group.key]: value }));
    return acc.flatMap((attributes) =>
      group.values.map((value) => ({ ...attributes, [group.key]: value })),
    );
  }, []);
}

export function attributeSignature(attributes: VariantAttributes): string {
  return Object.entries(attributes)
    .filter(([, value]) => value.trim())
    .sort(([a], [b]) => a.localeCompare(b, "tr"))
    .map(([key, value]) => `${key}=${value}`)
    .join("|");
}

export function matchesAttributes(variantAttributes: VariantAttributes, selected: VariantAttributes): boolean {
  return Object.entries(selected).every(([key, value]) => {
    if (!value.trim()) return true;
    return variantAttributes[key] === value;
  });
}

export function attributesSummary(attributes: VariantAttributes): string {
  return Object.entries(attributes)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `${key}: ${value}`)
    .join(" / ");
}

export function colorFromAttributes(attributes: VariantAttributes | null | undefined): string | null {
  if (!attributes) return null;
  for (const [key, value] of Object.entries(attributes)) {
    if (isColorKey(key) && value.trim()) return value.trim();
  }
  return null;
}
