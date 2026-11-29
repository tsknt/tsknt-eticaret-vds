export function normalizeGa4MeasurementId(value: string | null | undefined) {
  const id = (value ?? "").trim().toUpperCase();
  return /^G-[A-Z0-9]{5,20}$/.test(id) ? id : "";
}

export function normalizeMetaPixelId(value: string | null | undefined) {
  const id = (value ?? "").trim();
  return /^\d{5,20}$/.test(id) ? id : "";
}
