import type { PdfDocument } from "../../domain/PdfDocument.ts";
import type { PdfEngine } from "../../domain/PdfEngine.ts";
import { MuPdfDocumentAdapter } from "./MuPdfDocumentAdapter.ts";
import { openPdfDocument } from "./openPdfDocument.ts";

export class MuPdfEngineAdapter implements PdfEngine {
  open(source: Uint8Array): PdfDocument {
    return new MuPdfDocumentAdapter(openPdfDocument(source));
  }
}
