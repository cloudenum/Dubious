import assert from "node:assert/strict";
import test from "node:test";
import { parseExportDpi } from "../../src/organizer/ExportDpi.ts";

test("parses preset and custom export DPI with bounds validation", () => {
  assert.equal(parseExportDpi("300", ""), 300);
  assert.equal(parseExportDpi("custom", "600"), 600);
  assert.throws(() => parseExportDpi("custom", "0"), /1 to 2400/);
  assert.throws(() => parseExportDpi("custom", "2401"), /1 to 2400/);
  assert.throws(() => parseExportDpi("custom", "72.5"), /whole number/);
});
