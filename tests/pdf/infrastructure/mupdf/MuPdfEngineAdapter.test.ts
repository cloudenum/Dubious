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

function readPageText(source: Uint8Array, index: number): string {
  const document = mupdf.PDFDocument.openDocument(source, "application/pdf").asPDF();
  try {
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

test("rejects invalid reorder and split requests before mutating the document", () => {
  const adapter = new MuPdfEngineAdapter();
  const document = adapter.open(
    createPdf([
      { label: "ALPHA", width: 100, height: 100 },
      { label: "BETA", width: 200, height: 200 },
    ]),
  );

  try {
    assert.throws(() => document.reorderPages([0, 0]), /each page exactly once/);
    assert.throws(() => document.split([[0], [0]]), /partition all pages exactly once/);
    assert.match(readPageText(document.save(), 0), /ALPHA/);
  } finally {
    document.close();
  }
});
