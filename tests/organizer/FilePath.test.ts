import assert from "node:assert/strict";
import test from "node:test";
import { samePath } from "../../src/organizer/FilePath.ts";

test("matches Windows and POSIX path separators case-insensitively", () => {
  assert.equal(samePath("C:\\Docs\\File.PDF", "c:/docs/file.pdf"), true);
  assert.equal(samePath("/home/user/file.pdf", "/home/user/other.pdf"), false);
});
