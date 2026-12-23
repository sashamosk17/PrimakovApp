export function metric(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}
