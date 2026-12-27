/** At most one decimal, with thousands separated: 114, 112.5, 12,400. */
export function formatNumber(value: number): string {
  return value.toLocaleString('en', { maximumFractionDigits: 1 });
}
