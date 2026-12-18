import type { PdfDocument } from "./PdfDocument.ts";

export interface PdfEngine {
  open(source: Uint8Array): PdfDocument;
}
