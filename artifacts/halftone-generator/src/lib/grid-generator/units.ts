export type DisplayUnit = "mm" | "in";

const MM_PER_INCH = 25.4;

export function convertMm(valueMm: number, unit: DisplayUnit): number {
  return unit === "in" ? valueMm / MM_PER_INCH : valueMm;
}

export function convertFeedRate(valueMmPerMinute: number, unit: DisplayUnit): number {
  return convertMm(valueMmPerMinute, unit);
}

export function formatDistance(valueMm: number, unit: DisplayUnit, mmDecimals = 3): string {
  const decimals = unit === "in" ? 4 : mmDecimals;
  return parseFloat(convertMm(valueMm, unit).toFixed(decimals)).toString();
}

export function formatFeedRate(valueMmPerMinute: number, unit: DisplayUnit): string {
  const decimals = unit === "in" ? 2 : 0;
  return parseFloat(convertFeedRate(valueMmPerMinute, unit).toFixed(decimals)).toString();
}
