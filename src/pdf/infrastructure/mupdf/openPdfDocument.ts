import mupdf from "mupdf";

export function openPdfDocument(source: Uint8Array): InstanceType<typeof mupdf.PDFDocument> {
  const opened = mupdf.PDFDocument.openDocument(
    new Uint8Array(source),
    "application/pdf",
  );
  const document = opened.asPDF();

  if (!document) {
    opened.destroy();
    throw new TypeError("Input is not a PDF");
  }

  return document;
}
