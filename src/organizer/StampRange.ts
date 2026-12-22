export function validateStampRange(first: number, last: number, pageCount: number): void {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > pageCount) {
    throw new RangeError(`Choose a valid page range from 1 to ${pageCount}`);
  }
}

export function stampPageNumber(pageIndex: number, startAt: number): number {
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || !Number.isInteger(startAt) || startAt < 1) {
    throw new RangeError("Page number and starting number must be positive integers");
  }
  return pageIndex + startAt;
}

export function sessionIsDirty(pages: Parameters<typeof sessionStateKey>[0], baselineKey: string): boolean {
  return sessionStateKey(pages) !== baselineKey;
}

export function actualImageStampBounds(
  imageWidth: number,
  imageHeight: number,
  scalePercent: number,
): { width: number; height: number } {
  if (![imageWidth, imageHeight, scalePercent].every(Number.isFinite) || imageWidth <= 0 || imageHeight <= 0 || scalePercent <= 0) {
    throw new RangeError("Image dimensions and image scale must be positive");
  }
  const scale = scalePercent / 100;
  return { width: imageWidth * scale, height: imageHeight * scale };
}

export function sessionStateKey(pages: readonly {
  doc: number;
  source: number;
  storedRotation: number;
  rotation: number;
  crop?: readonly number[];
  stamps?: readonly {
    text?: string;
    image?: Uint8Array;
    opacity: number;
    rotation: number;
    x: number;
    y: number;
    size: number;
    font: string;
    width?: number;
    height?: number;
    behind: boolean;
  }[];
}[]): string {
  return JSON.stringify(pages.map((page) => ({
    doc: page.doc,
    source: page.source,
    storedRotation: page.storedRotation,
    rotation: page.rotation,
    crop: page.crop ?? null,
    stamps: (page.stamps ?? []).map((stamp) => ({
      text: stamp.text ?? null,
      image: stamp.image ? Array.from(stamp.image) : null,
      opacity: stamp.opacity,
      rotation: stamp.rotation,
      x: stamp.x,
      y: stamp.y,
      size: stamp.size,
      font: stamp.font,
      width: stamp.width ?? null,
      height: stamp.height ?? null,
      behind: stamp.behind,
    })),
  })));
}
