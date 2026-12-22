import assert from "node:assert/strict";
import test from "node:test";
import mupdf from "mupdf";
import { HyperPdfOptimizerAdapter } from "../../../../src/pdf/index.ts";

function createPdf(): Uint8Array {
  const document = new mupdf.PDFDocument();
  try {
    const page = document.addPage([0, 0, 100, 100], 0, null, "q Q");
    document.insertPage(-1, page);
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

test("compresses PDF bytes without growing output for every preset", async () => {
  const optimizer = new HyperPdfOptimizerAdapter();
  const source = createPdf();
  for (const preset of ["low", "medium", "high", "lossless"] as const) {
    const output = await optimizer.compress(source, preset);
    assert.ok(output.byteLength <= source.byteLength);
    const reopened = mupdf.PDFDocument.openDocument(output, "application/pdf").asPDF();
    try {
      assert.equal(reopened.countPages(), 1);
    } finally {
      reopened.destroy();
    }
  }
});
