import type { PdfDocument } from "../../domain/PdfDocument.ts";
import type { PdfEngine } from "../../domain/PdfEngine.ts";
import { MuPdfDocumentAdapter } from "./MuPdfDocumentAdapter.ts";
import { openPdfDocument } from "./openPdfDocument.ts";
import mupdf from "mupdf";

export class MuPdfEngineAdapter implements PdfEngine {
  open(source: Uint8Array, password?: string): PdfDocument {
    return new MuPdfDocumentAdapter(openPdfDocument(source, password));
  }

  createFromImages(
    images: readonly { bytes: Uint8Array; format: "png" | "jpg" | "webp" }[],
    pageSize: "fit" | "a4" | "letter",
    orientation: "auto" | "portrait" | "landscape",
    marginPoints: number,
  ): Uint8Array {
    if (images.length === 0) throw new RangeError("Choose at least one image");
    if (!Number.isFinite(marginPoints) || marginPoints < 0) throw new RangeError("Margin must be non-negative");
    const output = new mupdf.PDFDocument();
    try {
      for (const entry of images) {
        const image = new mupdf.Image(entry.bytes);
        try {
          const imageWidth = image.getWidth() * 72 / 96;
          const imageHeight = image.getHeight() * 72 / 96;
          const isLandscape = orientation === "landscape" || (orientation === "auto" && imageWidth > imageHeight);
          const fit = [imageWidth + marginPoints * 2, imageHeight + marginPoints * 2];
          const fixed = pageSize === "a4" ? [595.28, 841.89] : [612, 792];
          const pageWidth = pageSize === "fit" ? fit[0] : (isLandscape ? fixed[1] : fixed[0]);
          const pageHeight = pageSize === "fit" ? fit[1] : (isLandscape ? fixed[0] : fixed[1]);
          if (pageWidth <= marginPoints * 2 || pageHeight <= marginPoints * 2) {
            throw new RangeError("Margins are too large for the selected page size");
          }
          const scale = Math.min((pageWidth - marginPoints * 2) / imageWidth, (pageHeight - marginPoints * 2) / imageHeight);
          const width = imageWidth * scale;
          const height = imageHeight * scale;
          const imageRef = output.addImage(image);
          const resources = output.addObject({ XObject: { Im0: imageRef } });
          const content = `q ${width} 0 0 ${height} ${marginPoints} ${marginPoints} cm /Im0 Do Q`;
          const page = output.addPage([0, 0, pageWidth, pageHeight], 0, resources, content);
          output.insertPage(-1, page);
        } finally {
          image.destroy();
        }
      }
      const buffer = output.saveToBuffer("garbage");
      try { return new Uint8Array(buffer.asUint8Array()); } finally { buffer.destroy(); }
    } finally {
      output.destroy();
    }
  }
}
