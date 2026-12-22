export function parseExportDpi(preset: string, custom: string): number {
  const dpi = preset === "custom" ? Number(custom) : Number(preset);
  if (!Number.isInteger(dpi) || dpi < 1 || dpi > 2400) {
    throw new RangeError("DPI must be a whole number from 1 to 2400");
  }
  return dpi;
}
