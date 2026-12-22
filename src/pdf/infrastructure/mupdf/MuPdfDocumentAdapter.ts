import mupdf from "mupdf";
import type { PdfDocument } from "../../domain/PdfDocument.ts";
import type { PdfMetadata } from "../../domain/PdfMetadata.ts";
import type { PageBounds, PageRotation } from "../../domain/PdfTypes.ts";
import { openPdfDocument } from "./openPdfDocument.ts";

export class MuPdfDocumentAdapter implements PdfDocument {
  private closed = false;
  private stampResourceId = 0;

  constructor(private readonly document: InstanceType<typeof mupdf.PDFDocument>) {}

  pageCount(): number {
    return this.ensureOpen().countPages();
  }

  metadata(): PdfMetadata {
    const document = this.ensureOpen();
    const value = (key: string) => document.getMetaData(key) ?? "";
    const version = document.getVersion();
    return {
      title: value("info:Title"),
      author: value("info:Author"),
      subject: value("info:Subject"),
      keywords: value("info:Keywords"),
      creator: value("info:Creator"),
      producer: value("info:Producer"),
      creationDate: value("info:CreationDate"),
      modificationDate: value("info:ModDate"),
      version: `${Math.floor(version / 10)}.${version % 10}`,
      pageCount: document.countPages(),
    };
  }

  pageRotation(index: number): PageRotation {
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);

    try {
      // shortcut: reads /Rotate from the page dict only; inherited page-tree rotation is ignored
      const value = page.getObject().get("Rotate");
      const raw =
        typeof value === "number"
          ? value
          : typeof value === "object" && value !== null
            ? value.asNumber()
            : 0;
      const normalized = (((Math.round(raw / 90) * 90) % 360) + 360) % 360;
      return normalized as PageRotation;
    } finally {
      page.destroy();
    }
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

  renderPage(index: number, maxSize: number): Uint8Array<ArrayBuffer> {
    if (!Number.isFinite(maxSize) || maxSize <= 0) {
      throw new RangeError("Render size must be a positive finite number");
    }

    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);

    try {
      const bounds = page.getBounds();
      const width = bounds[2] - bounds[0];
      const height = bounds[3] - bounds[1];
      if (!(width > 0 && height > 0)) {
        throw new RangeError("Page has empty bounds");
      }

      const scale = maxSize / Math.max(width, height);
      const pixmap = page.toPixmap(
        mupdf.Matrix.scale(scale, scale),
        mupdf.ColorSpace.DeviceRGB,
        false,
      );
      try {
        return new Uint8Array(pixmap.asPNG());
      } finally {
        pixmap.destroy();
      }
    } finally {
      page.destroy();
    }
  }

  exportPage(index: number, dpi: number, format: "png" | "jpg", quality = 90): Uint8Array {
    if (!Number.isFinite(dpi) || dpi <= 0 || dpi > 2400) throw new RangeError("DPI must be between 1 and 2400");
    if (!Number.isInteger(quality) || quality < 1 || quality > 100) throw new RangeError("JPEG quality must be 1-100");
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);
    try {
      const pixmap = page.toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceRGB, false);
      try {
        return new Uint8Array(format === "png" ? pixmap.asPNG() : pixmap.asJPEG(quality, false));
      } finally {
        pixmap.destroy();
      }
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

  duplicatePage(index: number): void {
    const document = this.ensureOpen();
    const pageCount = document.countPages();
    this.validatePageIndex(index, pageCount);
    document.graftPage(index + 1, document, index);
  }

  cropPage(index: number, margins: readonly [number, number, number, number]): void {
    if (margins.some((margin) => !Number.isFinite(margin) || margin < 0)) {
      throw new RangeError("Crop margins must be finite non-negative numbers");
    }
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);
    try {
      const bounds = page.getBounds("CropBox");
      const [left, top, right, bottom] = margins;
      const cropped: [number, number, number, number] = [
        bounds[0] + left,
        bounds[1] + top,
        bounds[2] - right,
        bounds[3] - bottom,
      ];
      if (cropped[2] <= cropped[0] || cropped[3] <= cropped[1]) {
        throw new RangeError("Crop margins must leave positive page width and height");
      }
      page.setPageBox("CropBox", cropped);
    } finally {
      page.destroy();
    }
  }

  stampText(index: number, text: string, options: { opacity: number; rotation: number; x: number; y: number; size: number; font: "Helvetica" | "Times-Roman" | "Courier"; behind: boolean }): void {
    if (!text.trim()) throw new RangeError("Stamp text cannot be empty");
    if (!Number.isFinite(options.opacity) || options.opacity < 0 || options.opacity > 1) throw new RangeError("Opacity must be 0-1");
    if (![options.rotation, options.x, options.y, options.size].every(Number.isFinite) || options.size <= 0) {
      throw new RangeError("Stamp position, rotation, and size must be valid");
    }
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);
    try {
      const bounds = page.getBounds();
      const resourceId = this.stampResourceId++;
      const fontName = `DubiousStamp${resourceId}`;
      const graphicsName = `DubiousGS${resourceId}`;
      const font = document.addSimpleFont(new mupdf.Font(options.font), "Latin");
      const resources = page.getObject().get("Resources");
      const resourceDict = resources && !resources.isNull() ? resources : document.newDictionary();
      const existingFonts = resourceDict.get("Font");
      const fonts = existingFonts && !existingFonts.isNull() ? existingFonts : document.newDictionary();
      fonts.put(fontName, font);
      resourceDict.put("Font", document.addObject(fonts));
      const escaped = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      const radians = options.rotation * Math.PI / 180;
      const c = Math.cos(radians).toFixed(5);
      const s = Math.sin(radians).toFixed(5);
      const x = (bounds[0] + options.x).toFixed(2);
      const y = (bounds[3] - options.y).toFixed(2);
      const graphicsState = options.opacity < 1 ? `/${graphicsName} gs ` : "";
      const content = `q ${graphicsState}BT /${fontName} ${options.size} Tf ${c} ${s} ${-Number(s).toFixed(5)} ${c} ${x} ${y} Tm (${escaped}) Tj ET Q`;
      const stream = document.addStream(content, {});
      const oldContents = page.getObject().get("Contents");
      page.getObject().put("Contents", combinedContents(document, oldContents, stream, options.behind));
      if (options.opacity < 1) {
        const existingExt = resourceDict.get("ExtGState");
        const ext = existingExt && !existingExt.isNull() ? existingExt : document.newDictionary();
        const state = document.newDictionary();
        state.put("ca", options.opacity);
        state.put("CA", options.opacity);
        ext.put(graphicsName, document.addObject(state));
        resourceDict.put("ExtGState", document.addObject(ext));
      }
      page.getObject().put("Resources", document.addObject(resourceDict));
    } finally {
      page.destroy();
    }
  }

  stampImage(index: number, bytes: Uint8Array, options: { opacity: number; rotation: number; x: number; y: number; width: number; height: number; behind: boolean }): void {
    if (![options.opacity, options.rotation, options.x, options.y, options.width, options.height].every(Number.isFinite) ||
        options.opacity < 0 || options.opacity > 1 || options.width <= 0 || options.height <= 0) {
      throw new RangeError("Image stamp bounds and opacity are invalid");
    }
    const document = this.ensureOpen();
    this.validatePageIndex(index, document.countPages());
    const page = document.loadPage(index);
    try {
      const image = new mupdf.Image(bytes);
      try {
        const bounds = page.getBounds();
        const object = document.addImage(image);
        const resourceId = this.stampResourceId++;
        const imageName = `DubiousStampImage${resourceId}`;
        const graphicsName = `DubiousGS${resourceId}`;
        const existingResources = page.getObject().get("Resources");
        const resources = existingResources && !existingResources.isNull() ? existingResources : document.newDictionary();
        const existingXObjects = resources.get("XObject");
        const xObjects = existingXObjects && !existingXObjects.isNull() ? existingXObjects : document.newDictionary();
        xObjects.put(imageName, object);
        resources.put("XObject", document.addObject(xObjects));
        const graphicsState = options.opacity < 1 ? `/${graphicsName} gs ` : "";
        if (options.opacity < 1) {
          const existingExt = resources.get("ExtGState");
          const ext = existingExt && !existingExt.isNull() ? existingExt : document.newDictionary();
          const state = document.newDictionary();
          state.put("ca", options.opacity);
          state.put("CA", options.opacity);
          ext.put(graphicsName, document.addObject(state));
          resources.put("ExtGState", document.addObject(ext));
        }
        page.getObject().put("Resources", document.addObject(resources));
        const radians = options.rotation * Math.PI / 180;
        const c = Math.cos(radians).toFixed(5);
        const s = Math.sin(radians).toFixed(5);
        const y = bounds[3] - options.y - options.height;
        const content = `q ${graphicsState}${Number(c) * options.width} ${Number(s) * options.width} ${-Number(s) * options.height} ${Number(c) * options.height} ${options.x} ${y} cm /${imageName} Do Q`;
        const stream = document.addStream(content, {});
        const oldContents = page.getObject().get("Contents");
        page.getObject().put("Contents", combinedContents(document, oldContents, stream, options.behind));
      } finally {
        image.destroy();
      }
    } finally {
      page.destroy();
    }
  }

  reorderPages(order: readonly number[]): void {
    const document = this.ensureOpen();
    const pageCount = document.countPages();

    if (order.length === 0) throw new RangeError("Page order must retain at least one page");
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

  mergeFrom(source: Uint8Array, password?: string): void {
    const destination = this.ensureOpen();
    const sourceDocument = openPdfDocument(source, password);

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
    if (new Set(pageIndexes).size !== pageIndexes.length) {
      throw new RangeError("Split groups must use each selected page only once");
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

  save(options = "garbage=compact,compress"): Uint8Array {
    return this.saveDocument(this.ensureOpen(), options);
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

  private saveDocument(document: InstanceType<typeof mupdf.PDFDocument>, options = "garbage=compact,compress"): Uint8Array {
    const buffer = document.saveToBuffer(options);
    try {
      return new Uint8Array(buffer.asUint8Array());
    } finally {
      buffer.destroy();
    }
  }
}

function combinedContents(
  document: InstanceType<typeof mupdf.PDFDocument>,
  existing: ReturnType<InstanceType<typeof mupdf.PDFDocument>["newDictionary"]> | null,
  stamp: ReturnType<InstanceType<typeof mupdf.PDFDocument>["addStream"]>,
  behind: boolean,
): ReturnType<InstanceType<typeof mupdf.PDFDocument>["addStream"]> {
  if (!existing || existing.isNull()) return stamp;
  const array = document.newArray();
  if (behind) array.push(stamp);
  const contents = existing.isArray() ? Array.from({ length: existing.length }, (_, index) => existing.get(index)) : [existing];
  for (const content of contents) array.push(content);
  if (!behind) array.push(stamp);
  return array as unknown as ReturnType<InstanceType<typeof mupdf.PDFDocument>["addStream"]>;
}
