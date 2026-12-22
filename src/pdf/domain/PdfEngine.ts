import type { PdfDocument } from "./PdfDocument.ts";

export interface PdfEngine {
  open(source: Uint8Array, password?: string): PdfDocument;
  createFromImages(images: readonly { bytes: Uint8Array; format: "png" | "jpg" | "webp" }[], pageSize: "fit" | "a4" | "letter", orientation: "auto" | "portrait" | "landscape", marginPoints: number): Uint8Array;
}
