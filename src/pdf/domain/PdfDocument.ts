import type { PageBounds, PageRotation } from "./PdfTypes.ts";

export interface PdfDocument {
  pageCount(): number;
  pageBounds(index: number): PageBounds;
  setPageRotation(index: number, rotation: PageRotation): void;
  reorderPages(order: readonly number[]): void;
  deletePages(indices: readonly number[]): void;
  mergeFrom(source: Uint8Array): void;
  split(groups: readonly (readonly number[])[]): Uint8Array[];
  save(): Uint8Array;
  close(): void;
}
