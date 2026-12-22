export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return value.toLocaleString("en-US");
}

export function formatPercent(
  part: number,
  total: number,
  decimals = 1,
): string {
  if (!total || total <= 0) {
    return "0%";
  }
  return `${((part / total) * 100).toFixed(decimals)}%`;
}

export function humanizeKey(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function sumRecordValues(record: Record<string, number> | undefined): number {
  if (!record) return 0;
  return Object.values(record).reduce((acc, n) => acc + (Number(n) || 0), 0);
}
