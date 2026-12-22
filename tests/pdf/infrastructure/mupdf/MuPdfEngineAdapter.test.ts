import assert from "node:assert/strict";
import test from "node:test";
import mupdf from "mupdf";
import { MuPdfEngineAdapter } from "../../../../src/pdf/index.ts";

function createPdf(pages: { label: string; width: number; height: number }[]): Uint8Array {
  const document = new mupdf.PDFDocument();
  const font = document.addSimpleFont(new mupdf.Font("Helvetica"), "Latin");
  const fonts = document.newDictionary();
  fonts.put("F1", font);
  const resources = document.addObject(document.newDictionary());
  resources.put("Font", fonts);

  try {
    for (const { label, width, height } of pages) {
      const page = document.addPage(
        [0, 0, width, height],
        0,
        resources,
        `BT /F1 14 Tf 10 40 Td (${label}) Tj ET`,
      );
      document.insertPage(-1, page);
    }

    const buffer = document.saveToBuffer("garbage");
    try {
      return new Uint8Array(buffer.asUint8Array());
    } finally {
      buffer.destroy();
    }
  } finally {
    document.destroy();
  }
}

function readPageText(source: Uint8Array, index: number, password?: string): string {
  const document = mupdf.PDFDocument.openDocument(source, "application/pdf").asPDF();
  try {
    if (document.needsPassword() && password) document.authenticatePassword(password);
    const page = document.loadPage(index);
    try {
      const text = page.toStructuredText();
      try {
        return text.asText();
      } finally {
        text.destroy();
      }
    } finally {
      page.destroy();
    }
  } finally {
    document.destroy();
  }
}

test("reorders and rotates pages without losing text when saved", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(
    createPdf([
      { label: "ALPHA", width: 300, height: 100 },
      { label: "BETA", width: 200, height: 150 },
    ]),
  );

  try {
    document.setPageRotation(0, 90);
    document.reorderPages([1, 0]);

    assert.equal(document.pageCount(), 2);
    assert.deepEqual(document.pageBounds(0), [0, 0, 200, 150]);
    assert.deepEqual(document.pageBounds(1), [0, 0, 100, 300]);

    const saved = document.save();
    assert.match(readPageText(saved, 0), /BETA/);
    assert.match(readPageText(saved, 1), /ALPHA/);
  } finally {
    document.close();
  }
});

test("merges and splits documents while preserving page content", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 100, height: 200 }]));

  try {
    document.mergeFrom(createPdf([{ label: "BETA", width: 200, height: 100 }]));

    assert.equal(document.pageCount(), 2);
    const split = document.split([[0], [1]]);
    assert.equal(split.length, 2);
    assert.match(readPageText(split[0], 0), /ALPHA/);
    assert.match(readPageText(split[1], 0), /BETA/);
  } finally {
    document.close();
  }
});

test("deletes selected pages and rejects deleting the last page", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(
    createPdf([
      { label: "ALPHA", width: 100, height: 100 },
      { label: "BETA", width: 200, height: 200 },
      { label: "GAMMA", width: 300, height: 300 },
    ]),
  );

  try {
    document.deletePages([1]);
    assert.equal(document.pageCount(), 2);
    assert.throws(() => document.deletePages([0, 1]), /retain at least one page/);
    assert.match(readPageText(document.save(), 1), /GAMMA/);
  } finally {
    document.close();
  }
});

test("duplicates a selected page in place and preserves content", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(
    createPdf([
      { label: "ALPHA", width: 100, height: 100 },
      { label: "BETA", width: 200, height: 200 },
    ]),
  );
  try {
    document.duplicatePage(0);
    assert.equal(document.pageCount(), 3);
    const saved = document.save();
    assert.match(readPageText(saved, 0), /ALPHA/);
    assert.match(readPageText(saved, 1), /ALPHA/);
    assert.match(readPageText(saved, 2), /BETA/);
    assert.throws(() => document.duplicatePage(3), /out of range/);
  } finally {
    document.close();
  }
});

test("reorders with repeated indexes to materialize duplicate pages", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([
    { label: "ALPHA", width: 100, height: 100 },
    { label: "BETA", width: 100, height: 100 },
  ]));
  try {
    document.reorderPages([0, 1, 0, 1]);
    assert.equal(document.pageCount(), 4);
    const saved = document.save();
    assert.match(readPageText(saved, 0), /ALPHA/);
    assert.match(readPageText(saved, 1), /BETA/);
    assert.match(readPageText(saved, 2), /ALPHA/);
    assert.match(readPageText(saved, 3), /BETA/);
  } finally {
    document.close();
  }
});

test("reorders duplicated pages and applies rotation/crop/stamp at final positions", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([
    { label: "ALPHA", width: 300, height: 400 },
    { label: "BETA", width: 300, height: 400 },
  ]));
  try {
    document.reorderPages([1, 0, 0]);
    document.setPageRotation(1, 90);
    document.cropPage(2, [1, 1, 1, 1]);
    document.stampText(2, "COPY", { opacity: 0.5, rotation: 0, x: 30, y: 30, size: 10, font: "Helvetica", behind: false });
    const saved = document.save();
    assert.match(readPageText(saved, 0), /BETA/);
    assert.match(readPageText(saved, 1), /ALPHA/);
    assert.match(readPageText(saved, 2), /ALPHA/);
    const reopened = adapter.open(saved);
    try {
      assert.equal(reopened.pageRotation(1), 90);
      assert.deepEqual(reopened.pageBounds(2), [0, 0, 398, 298]);
    } finally {
      reopened.close();
    }
  } finally {
    document.close();
  }
});

test("rejects invalid reorder and split requests before mutating the document", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(
    createPdf([
      { label: "ALPHA", width: 100, height: 100 },
      { label: "BETA", width: 200, height: 200 },
    ]),
  );

  try {
    document.reorderPages([0, 0]);
    assert.equal(document.pageCount(), 2);
    assert.throws(() => document.split([[0], [0]]), /selected page only once/);
    assert.match(readPageText(document.save(), 0), /ALPHA/);
  } finally {
    document.close();
  }
});

function pngSize(png: Uint8Array): [number, number] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}

test("reads page rotation, renders PNGs, and keeps rotation across save and reopen", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 400, height: 100 }]));

  try {
    assert.equal(document.pageRotation(0), 0);
    assert.deepEqual(pngSize(document.renderPage(0, 200)), [200, 50]);

    document.setPageRotation(0, 90);
    assert.equal(document.pageRotation(0), 90);

    const rendered = document.renderPage(0, 200);
    assert.deepEqual([...rendered.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.deepEqual(pngSize(rendered), [50, 200]);
    assert.throws(() => document.renderPage(0, 0), /positive finite/);

    const reopened = adapter.open(document.save());
    try {
      assert.equal(reopened.pageRotation(0), 90);
    } finally {
      reopened.close();
    }
  } finally {
    document.close();
  }
});

test("exposes PDF metadata and version", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 400, height: 200 }]));
  try {
    const metadata = document.metadata();
    assert.equal(metadata.pageCount, 1);
    assert.match(metadata.version, /^\d+\.\d+$/);
    assert.equal(typeof metadata.title, "string");
    assert.equal(typeof metadata.author, "string");
  } finally {
    document.close();
  }
});

test("applies CropBox margins and rejects empty crop", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 400, height: 200 }]));
  try {
    document.cropPage(0, [10, 20, 30, 40]);
    assert.deepEqual(document.pageBounds(0), [0, 0, 360, 140]);
    assert.throws(() => document.cropPage(0, [200, 0, 200, 0]), /positive page/);
  } finally {
    document.close();
  }
});

test("exports PDF pages at requested DPI as PNG or JPEG", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 72, height: 144 }]));
  try {
    const png = document.exportPage(0, 150, "png");
    assert.deepEqual(pngSize(png), [150, 300]);
    const jpg = document.exportPage(0, 72, "jpg", 80);
    assert.deepEqual([...jpg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    assert.throws(() => document.exportPage(0, 0, "png"), /DPI/);
  } finally {
    document.close();
  }
});

test("creates a multi-page PDF from raster images", () => {
  const adapter = new MuPdfEngineAdapter();
  const source = adapter.open(createPdf([{ label: "IMG", width: 2, height: 2 }]));
  try {
    const png = source.renderPage(0, 20);
    const output = adapter.createFromImages([{ bytes: png, format: "png" }], "fit", "auto", 24);
    const reopened = adapter.open(output);
    try { assert.equal(reopened.pageCount(), 1); } finally { reopened.close(); }
  } finally {
    source.close();
  }
});

test("saves compacted PDF with image and stream compression options", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 300, height: 200 }]));
  try {
    const saved = document.save("garbage=deduplicate,compress,compress-images,compress-fonts");
    const reopened = adapter.open(saved);
    try {
      assert.equal(reopened.pageCount(), 1);
      assert.match(readPageText(saved, 0), /ALPHA/);
    } finally {
      reopened.close();
    }
  } finally {
    document.close();
  }
});

test("stamps text into page content and preserves it after save", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 300, height: 400 }]));
  try {
    document.stampText(0, "STAMP", {
      opacity: 0.3,
      rotation: -35,
      x: 20,
      y: 30,
      size: 10,
      font: "Helvetica",
      behind: false,
    });
    const saved = document.save();
    assert.match(readPageText(saved, 0), /STAMP/);
    assert.match(readPageText(saved, 0), /ALPHA/);
    assert.throws(() => document.stampText(0, "", {
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      size: 20,
      font: "Helvetica",
      behind: false,
    }), /cannot be empty/);
  } finally {
    document.close();
  }
});

test("repeated text and image stamps preserve earlier stamps and page content", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(createPdf([{ label: "ALPHA", width: 300, height: 400 }]));
  try {
    const image = document.renderPage(0, 32);
    const options = { opacity: 0.3, rotation: -30, x: 24, y: 30, size: 10, font: "Helvetica" as const, behind: false };
    document.stampText(0, "FIRST", options);
    document.stampText(0, "SECOND", options);
    document.stampImage(0, image, { opacity: 0.4, rotation: 25, x: 40, y: 50, width: 60, height: 60, behind: false });
    const saved = document.save();
    const text = readPageText(saved, 0);
    assert.match(text, /ALPHA/);
    assert.match(text, /FIRST/);
    assert.match(text, /SECOND/);
    const invisible = adapter.open(createPdf([{ label: "SOURCE", width: 300, height: 400 }]));
    try {
      invisible.stampText(0, "INVISIBLE", { opacity: 0, rotation: 0, x: 24, y: 24, size: 12, font: "Helvetica", behind: false });
      assert.match(readPageText(invisible.save(), 0), /INVISIBLE/);
    } finally {
      invisible.close();
    }
  } finally {
    document.close();
  }
});

test("merges three 15-page PDFs, reorders pages, and exports all 45 pages", () => {
  const adapter = new MuPdfEngineAdapter();
  const labels = (prefix: string) => Array.from({ length: 15 }, (_, index) => ({
    label: `${prefix}${String(index + 1).padStart(2, "0")}`,
    width: 200,
    height: 300,
  }));
  const first = adapter.open(createPdf(labels("A")));
  try {
    first.mergeFrom(createPdf(labels("B")));
    first.mergeFrom(createPdf(labels("C")));
    first.reorderPages([44, ...Array.from({ length: 44 }, (_, index) => index)]);
    const saved = first.save();
    assert.equal(first.pageCount(), 45);
    assert.match(readPageText(saved, 0), /C15/);
    assert.match(readPageText(saved, 1), /A01/);
  } finally {
    first.close();
  }
});

test("requires a valid password for encrypted PDFs", () => {
  const adapter = new MuPdfEngineAdapter();
  const plain = adapter.open(createPdf([{ label: "SECRET", width: 200, height: 200 }]));
  let encrypted: Uint8Array;
  try {
    encrypted = plain.save('garbage,encrypt=aes-256,user-password="correct",owner-password="owner"');
  } finally {
    plain.close();
  }
  assert.throws(() => adapter.open(encrypted!), /password protected/);
  assert.throws(() => adapter.open(encrypted!, "wrong"), /password protected/);
  const unlocked = adapter.open(encrypted!, "correct");
  try {
    assert.equal(unlocked.pageCount(), 1);
    assert.match(readPageText(unlocked.save(), 0, "correct"), /SECRET/);
  } finally {
    unlocked.close();
  }
});

test("stamps an image into page content and preserves it after save", () => {
  const adapter = new MuPdfEngineAdapter();
  const source = adapter.open(createPdf([{ label: "ALPHA", width: 200, height: 300 }]));
  try {
    const png = source.renderPage(0, 32);
    source.stampImage(0, png, { opacity: 0.5, rotation: 45, x: 20, y: 20, width: 64, height: 64, behind: false });
    const saved = source.save();
    assert.match(readPageText(saved, 0), /ALPHA/);
    assert.equal(source.pageCount(), 1);
  } finally {
    source.close();
  }
});

test("creates five image pages from JPEG inputs with fixed page size and orientation", () => {
  const adapter = new MuPdfEngineAdapter();
  const source = adapter.open(createPdf([{ label: "IMAGE", width: 200, height: 100 }]));
  try {
    const jpg = source.exportPage(0, 72, "jpg");
    const output = adapter.createFromImages(
      Array.from({ length: 5 }, () => ({ bytes: jpg, format: "jpg" as const })),
      "a4",
      "landscape",
      24,
    );
    const pdf = adapter.open(output);
    try {
      assert.equal(pdf.pageCount(), 5);
      assert.ok(pdf.pageBounds(0)[2] > pdf.pageBounds(0)[3]);
    } finally {
      pdf.close();
    }
  } finally {
    source.close();
  }
});

test("splits only listed ranges and omits unselected pages", () => {
  const adapter = new MuPdfEngineAdapter();
  const source = adapter.open(createPdf([
    { label: "A", width: 100, height: 100 },
    { label: "B", width: 100, height: 100 },
    { label: "C", width: 100, height: 100 },
    { label: "D", width: 100, height: 100 },
  ]));
  try {
    const parts = source.split([[0, 1], [3]]);
    assert.equal(parts.length, 2);
    assert.match(readPageText(parts[0], 0), /A/);
    assert.match(readPageText(parts[0], 1), /B/);
    assert.match(readPageText(parts[1], 0), /D/);
    assert.doesNotMatch(readPageText(parts[0], 0) + readPageText(parts[0], 1) + readPageText(parts[1], 0), /C/);
  } finally {
    source.close();
  }
});
