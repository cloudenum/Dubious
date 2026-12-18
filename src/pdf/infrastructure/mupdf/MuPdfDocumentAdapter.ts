import mupdf from "mupdf";
import type { PdfDocument } from "../../domain/PdfDocument.ts";
import type { PageBounds, PageRotation } from "../../domain/PdfTypes.ts";
import { openPdfDocument } from "./openPdfDocument.ts";

export class MuPdfDocumentAdapter implements PdfDocument {
  private closed = false;

  constructor(private readonly document: InstanceType<typeof mupdf.PDFDocument>) {}

  pageCount(): number {
    return this.ensureOpen().countPages();
  }

  pageBounds(index: number): PageBounds {
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);

    try {
      const bounds = page.getBounds();
      return [bounds[0], bounds[1], bounds[2], bounds[3]];
    } finally {
      page.destroy();
    }
  }

  setPageRotation(index: number, rotation: PageRotation): void {
    if (![0, 90, 180, 270].includes(rotation)) {
      throw new RangeError("Rotation must be 0, 90, 180, or 270 degrees");
    }

    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);

    try {
      page.getObject().put("Rotate", rotation);
    } finally {
      page.destroy();
    }
  }

  reorderPages(order: readonly number[]): void {
    const document = this.ensureOpen();
    const pageCount = document.countPages();

    if (order.length !== pageCount || new Set(order).size !== pageCount) {
      throw new RangeError("Page order must contain each page exactly once");
    }

    order.forEach((index) => this.validatePageIndex(index, pageCount));
    document.rearrangePages([...order]);
  }

  deletePages(indices: readonly number[]): void {
    const document = this.ensureOpen();
    const pageCount = document.countPages();
    const deleted = new Set(indices);

    if (deleted.size !== indices.length) {
      throw new RangeError("Page indexes to delete must be unique");
    }

    indices.forEach((index) => this.validatePageIndex(index, pageCount));

    if (deleted.size >= pageCount) {
      throw new RangeError("A PDF must retain at least one page");
    }

    document.rearrangePages(
      Array.from({ length: pageCount }, (_, index) => index).filter(
        (index) => !deleted.has(index),
      ),
    );
  }

  mergeFrom(source: Uint8Array): void {
    const destination = this.ensureOpen();
    const sourceDocument = openPdfDocument(source);

    try {
      const pageCount = sourceDocument.countPages();
      if (pageCount === 0) {
        throw new RangeError("Cannot merge a PDF with no pages");
      }

      for (let index = 0; index < pageCount; index += 1) {
        destination.graftPage(-1, sourceDocument, index);
      }
    } finally {
      sourceDocument.destroy();
    }
  }

  split(groups: readonly (readonly number[])[]): Uint8Array[] {
    const source = this.ensureOpen();
    const pageCount = source.countPages();

    if (groups.length < 2) {
      throw new RangeError("Split requires at least two output groups");
    }

    if (groups.some((group) => group.length === 0)) {
      throw new RangeError("Split groups cannot be empty");
    }

    const pageIndexes = groups.flatMap((group) => group);
    if (pageIndexes.length !== pageCount || new Set(pageIndexes).size !== pageCount) {
      throw new RangeError("Split groups must partition all pages exactly once");
    }
    pageIndexes.forEach((index) => this.validatePageIndex(index, pageCount));

    return groups.map((group) => {
      const output = new mupdf.PDFDocument();
      try {
        for (const index of group) {
          output.graftPage(-1, source, index);
        }
        return this.saveDocument(output);
      } finally {
        output.destroy();
      }
    });
  }

  save(): Uint8Array {
    return this.saveDocument(this.ensureOpen());
  }

  close(): void {
    if (!this.closed) {
      this.document.destroy();
      this.closed = true;
    }
  }

  private ensureOpen(): InstanceType<typeof mupdf.PDFDocument> {
    if (this.closed) {
      throw new Error("PDF document is closed");
    }

    return this.document;
  }

  private validatePageIndex(index: number, pageCount: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= pageCount) {
      throw new RangeError(`Page index out of range: ${index}`);
    }
  }

  private saveDocument(document: InstanceType<typeof mupdf.PDFDocument>): Uint8Array {
    const buffer = document.saveToBuffer("garbage");
    try {
      return new Uint8Array(buffer.asUint8Array());
    } finally {
      buffer.destroy();
    }
  }
}
