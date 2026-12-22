import type { PageBounds, PageRotation } from "./PdfTypes.ts";
import type { PdfMetadata } from "./PdfMetadata.ts";

export interface PdfDocument {
  pageCount(): number;
  metadata(): PdfMetadata;
  pageRotation(index: number): PageRotation;
  pageBounds(index: number): PageBounds;
  renderPage(index: number, maxSize: number): Uint8Array<ArrayBuffer>;
  setPageRotation(index: number, rotation: PageRotation): void;
  duplicatePage(index: number): void;
  cropPage(index: number, margins: readonly [number, number, number, number]): void;
  stampText(index: number, text: string, options: { opacity: number; rotation: number; x: number; y: number; size: number; font: "Helvetica" | "Times-Roman" | "Courier"; behind: boolean }): void;
  stampImage(index: number, bytes: Uint8Array, options: { opacity: number; rotation: number; x: number; y: number; width: number; height: number; behind: boolean }): void;
  exportPage(index: number, dpi: number, format: "png" | "jpg", quality?: number): Uint8Array;
  reorderPages(order: readonly number[]): void;
  deletePages(indices: readonly number[]): void;
  mergeFrom(source: Uint8Array, password?: string): void;
  split(groups: readonly (readonly number[])[]): Uint8Array[];
  save(options?: string): Uint8Array;
  close(): void;
}
