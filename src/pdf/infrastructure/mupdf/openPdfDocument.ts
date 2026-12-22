import mupdf from "mupdf";
import { PdfPasswordRequiredError } from "../../domain/PdfPasswordRequiredError.ts";

export function openPdfDocument(source: Uint8Array, password?: string): InstanceType<typeof mupdf.PDFDocument> {
  const opened = mupdf.PDFDocument.openDocument(
    new Uint8Array(source),
    "application/pdf",
  );
  const document = opened.asPDF();

  if (!document) {
    opened.destroy();
    throw new TypeError("Input is not a PDF");
  }

  if (document.needsPassword()) {
    const authenticated = password ? document.authenticatePassword(password) : 0;
    if (authenticated === 0) {
      document.destroy();
      throw new PdfPasswordRequiredError();
    }
  }

  return document;
}
