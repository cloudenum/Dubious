import type { PageRotation } from "../pdf/index.ts";

export interface OrganizerPage {
  readonly doc: number;
  readonly source: number;
  readonly storedRotation: PageRotation;
  readonly rotation: PageRotation;
  readonly crop?: readonly [number, number, number, number];
  readonly stamps?: readonly PageStamp[];
}

export interface PageStamp {
  readonly text?: string;
  readonly image?: Uint8Array;
  readonly opacity: number;
  readonly rotation: number;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly font: "Helvetica" | "Times-Roman" | "Courier";
  readonly width?: number;
  readonly height?: number;
  readonly behind: boolean;
}

export interface SavePlan {
  readonly deleteMerged: number[];
  readonly order: number[];
}

export function rotatePage(pages: readonly OrganizerPage[], index: number): OrganizerPage[] {
  return rotatePageBy(pages, index, 90);
}

export function rotatePageBy(
  pages: readonly OrganizerPage[],
  index: number,
  degrees: 90 | 180 | 270,
): OrganizerPage[] {
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
    throw new RangeError(`Page index out of range: ${index}`);
  }

  return pages.map((page, position) => {
    if (position !== index) {
      return page;
    }
    const next = ((page.rotation + degrees) % 360) as PageRotation;
    return { ...page, rotation: next };
  });
}

export function duplicatePage(pages: readonly OrganizerPage[], index: number): OrganizerPage[] {
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
    throw new RangeError(`Page index out of range: ${index}`);
  }
  return [...pages.slice(0, index + 1), { ...pages[index] }, ...pages.slice(index + 1)];
}

export function cropPages(
  pages: readonly OrganizerPage[],
  index: number,
  margins: readonly [number, number, number, number],
  scope: "current" | "odd" | "even" | "all",
  bounds: readonly [number, number, number, number],
): OrganizerPage[] {
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
    throw new RangeError(`Page index out of range: ${index}`);
  }
  if (margins.some((margin) => !Number.isFinite(margin) || margin < 0)) {
    throw new RangeError("Crop margins must be finite non-negative numbers");
  }
  return pages.map((page, position) => {
    const selected = scope === "all" || (scope === "current" && position === index) ||
      (scope === "odd" && position % 2 === 0) || (scope === "even" && position % 2 === 1);
    if (!selected) return page;
    const previous = page.crop ?? [0, 0, 0, 0];
    if (
      previous[0] + margins[0] + previous[2] + margins[2] >= bounds[2] - bounds[0] ||
      previous[1] + margins[1] + previous[3] + margins[3] >= bounds[3] - bounds[1]
    ) {
      throw new RangeError("Crop margins must leave positive page width and height");
    }
    return {
      ...page,
      crop: [
        previous[0] + margins[0],
        previous[1] + margins[1],
        previous[2] + margins[2],
        previous[3] + margins[3],
      ],
    };
  });
}

export function movePage(
  pages: readonly OrganizerPage[],
  from: number,
  insertBefore: number,
): OrganizerPage[] {
  if (!Number.isInteger(from) || from < 0 || from >= pages.length) {
    throw new RangeError(`Page index out of range: ${from}`);
  }
  if (!Number.isInteger(insertBefore) || insertBefore < 0 || insertBefore > pages.length) {
    throw new RangeError(`Insert position out of range: ${insertBefore}`);
  }

  const next = [...pages];
  const [page] = next.splice(from, 1);
  next.splice(insertBefore > from ? insertBefore - 1 : insertBefore, 0, page);
  return next;
}

export function removePage(pages: readonly OrganizerPage[], index: number): OrganizerPage[] {
  if (!Number.isInteger(index) || index < 0 || index >= pages.length) {
    throw new RangeError(`Page index out of range: ${index}`);
  }

  return pages.filter((_, position) => position !== index);
}

export function planSave(pages: readonly OrganizerPage[], sourceCounts: readonly number[]): SavePlan {
  if (sourceCounts.length === 0) {
    throw new RangeError("At least one source document is required");
  }

  const offsets: number[] = [];
  let total = 0;
  for (const count of sourceCounts) {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError(`Invalid source page count: ${count}`);
    }
    offsets.push(total);
    total += count;
  }

  const used = new Set<number>();
  const mergedPages: number[] = [];
  for (const page of pages) {
    if (!Number.isInteger(page.doc) || page.doc < 0 || page.doc >= sourceCounts.length) {
      throw new RangeError(`Source document out of range: ${page.doc}`);
    }
    if (!Number.isInteger(page.source) || page.source < 0 || page.source >= sourceCounts[page.doc]) {
      throw new RangeError(`Page index out of range: ${page.source}`);
    }
    const merged = offsets[page.doc] + page.source;
    used.add(merged);
    mergedPages.push(merged);
  }

  const deleteMerged: number[] = [];
  const rank = new Map<number, number>();
  for (let merged = 0; merged < total; merged += 1) {
    if (used.has(merged)) {
      rank.set(merged, rank.size);
    } else {
      deleteMerged.push(merged);
    }
  }

  return {
    deleteMerged,
    order: mergedPages.map((merged) => rank.get(merged)!),
  };
}

export function parseRanges(input: string, pageCount: number): number[][] {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new RangeError("Page count must be a positive integer");
  }
  const tokens = input.split(",").map((token) => token.trim());
  if (tokens.some((token) => token.length === 0)) {
    throw new RangeError("Enter page ranges such as 1-3, 4-6");
  }
  if (tokens.length < 2) {
    throw new RangeError("Split needs at least two parts");
  }

  const seen = new Set<number>();
  const groups: number[][] = [];
  for (const token of tokens) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!match) {
      throw new RangeError(`Invalid page range: ${token}`);
    }
    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);
    if (start < 1 || end < start || end > pageCount) {
      throw new RangeError(`Page range out of bounds: ${token}`);
    }
    const group: number[] = [];
    for (let page = start; page <= end; page += 1) {
      if (seen.has(page)) {
        throw new RangeError(`Page ${page} appears more than once`);
      }
      seen.add(page);
      group.push(page - 1);
    }
    groups.push(group);
  }

  return groups;
}

export function splitEveryPage(pageCount: number): number[][] {
  if (!Number.isInteger(pageCount) || pageCount < 2) {
    throw new RangeError("Split needs at least two pages");
  }
  return Array.from({ length: pageCount }, (_, index) => [index]);
}

export function splitAtInterval(pageCount: number, interval: number): number[][] {
  if (!Number.isInteger(pageCount) || pageCount < 2) {
    throw new RangeError("Split needs at least two pages");
  }
  if (!Number.isInteger(interval) || interval < 1 || interval >= pageCount) {
    throw new RangeError("Interval must be a positive integer smaller than page count");
  }
  const groups: number[][] = [];
  for (let start = 0; start < pageCount; start += interval) {
    groups.push(Array.from({ length: Math.min(interval, pageCount - start) }, (_, i) => start + i));
  }
  return groups;
}
