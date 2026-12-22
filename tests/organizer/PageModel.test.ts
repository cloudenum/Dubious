import assert from "node:assert/strict";
import test from "node:test";
import {
  movePage,
  duplicatePage,
  cropPages,
  parseRanges,
  planSave,
  removePage,
  rotatePage,
  rotatePageBy,
  splitAtInterval,
  splitEveryPage,
  type OrganizerPage,
} from "../../src/organizer/PageModel.ts";

function page(source: number, rotation: OrganizerPage["rotation"] = 0, doc = 0): OrganizerPage {
  return { doc, source, storedRotation: 0, rotation };
}

function sources(pages: OrganizerPage[]): number[] {
  return pages.map((entry) => entry.source);
}

test("rotates one page through all four orientations without mutating input", () => {
  const pages = [page(0), page(1)];
  const once = rotatePage(pages, 1);

  assert.equal(pages[1].rotation, 0);
  assert.equal(once[1].rotation, 90);
  assert.equal(rotatePage(once, 1)[1].rotation, 180);
  assert.equal(rotatePage([page(0, 270)], 0)[0].rotation, 0);
  assert.equal(once[0].rotation, 0);
  assert.throws(() => rotatePage(pages, 2), /out of range/);
  assert.equal(rotatePageBy(pages, 0, 180)[0].rotation, 180);
  assert.equal(rotatePageBy(pages, 1, 270)[1].rotation, 270);
});

test("duplicates a page in place without mutating input", () => {
  const pages = [page(0), page(1, 90), page(2)];
  const duplicated = duplicatePage(pages, 1);
  assert.deepEqual(duplicated.map((entry) => entry.source), [0, 1, 1, 2]);
  assert.equal(duplicated[2].rotation, 90);
  assert.deepEqual(sources(pages), [0, 1, 2]);
  assert.throws(() => duplicatePage(pages, 3), /out of range/);
});

test("applies crop margins by current, parity, or all-page scope", () => {
  const pages = [page(0), page(1), page(2), page(3)];
  const bounds = [0, 0, 600, 800] as const;
  const margins = [10, 20, 30, 40] as const;
  assert.deepEqual(cropPages(pages, 1, margins, "current", bounds).map((p) => p.crop), [
    undefined, margins, undefined, undefined,
  ]);
  assert.deepEqual(cropPages(pages, 1, margins, "odd", bounds).map((p) => p.crop), [
    margins, undefined, margins, undefined,
  ]);
  assert.throws(() => cropPages(pages, 0, [400, 0, 300, 0], "all", bounds), /positive page/);
  assert.throws(() => cropPages(pages, 0, [-1, 0, 0, 0], "all", bounds), /non-negative/);
});

test("moves pages using insert-before positions in the original list", () => {
  const pages = [page(0), page(1), page(2)];

  assert.deepEqual(sources(movePage(pages, 0, 3)), [1, 2, 0]);
  assert.deepEqual(sources(movePage(pages, 2, 0)), [2, 0, 1]);
  assert.deepEqual(sources(movePage(pages, 1, 2)), [0, 1, 2]);
  assert.deepEqual(sources(movePage(pages, 0, 1)), [0, 1, 2]);
  assert.deepEqual(sources(pages), [0, 1, 2]);
  assert.throws(() => movePage(pages, 0, 4), /out of range/);
  assert.throws(() => movePage(pages, 3, 0), /out of range/);
});

test("removes a page without mutating input", () => {
  const pages = [page(2), page(0), page(3)];

  assert.deepEqual(sources(removePage(pages, 1)), [2, 3]);
  assert.deepEqual(sources(pages), [2, 0, 3]);
  assert.throws(() => removePage(pages, -1), /out of range/);
});

test("plans deletions and post-deletion reorder for save", () => {
  const plan = planSave([page(2), page(0), page(3)], [4]);

  assert.deepEqual(plan.deleteMerged, [1]);
  assert.deepEqual(plan.order, [1, 0, 2]);
});

test("plans deletions and reorder across combined source documents", () => {
  // doc 0 has merged indexes 0-1, doc 1 has merged indexes 2-4
  const pages = [page(1, 0, 1), page(0, 0, 0), page(2, 0, 1)];
  const plan = planSave(pages, [2, 3]);

  assert.deepEqual(plan.deleteMerged, [1, 2]);
  assert.deepEqual(plan.order, [1, 0, 2]);
});

test("plans an identity order when nothing changed and rejects invalid page lists", () => {
  assert.deepEqual(planSave([page(0), page(1), page(2)], [3]), {
    deleteMerged: [],
    order: [0, 1, 2],
  });
  assert.deepEqual(planSave([page(0), page(0)], [2]), { deleteMerged: [1], order: [0, 0] });
  assert.throws(() => planSave([page(5)], [2]), /out of range/);
  assert.throws(() => planSave([page(0, 0, 1)], [2]), /document out of range/);
  assert.throws(() => planSave([], []), /source document/);
});

test("parses ranges into zero-based split groups", () => {
  assert.deepEqual(parseRanges("1-3, 4-6", 6), [
    [0, 1, 2],
    [3, 4, 5],
  ]);
  assert.deepEqual(parseRanges("1, 2 - 4", 4), [[0], [1, 2, 3]]);
  assert.deepEqual(parseRanges("3-4,1-2", 4), [
    [2, 3],
    [0, 1],
  ]);
});

test("rejects invalid range syntax, duplicates, bounds and fewer than two groups", () => {
  assert.throws(() => parseRanges("", 3), /Enter page ranges/);
  assert.throws(() => parseRanges("1-3", 3), /at least two parts/);
  assert.deepEqual(parseRanges("1-2, 4", 4), [[0, 1], [3]]);
  assert.throws(() => parseRanges("1-2, 2-3", 3), /more than once/);
  assert.throws(() => parseRanges("0-2, 3", 3), /out of bounds/);
  assert.throws(() => parseRanges("2-1, 3", 3), /out of bounds/);
  assert.throws(() => parseRanges("1-2, 4-5", 3), /out of bounds/);
  assert.throws(() => parseRanges("1-2, x", 3), /Invalid page range/);
});

test("splits every page into its own group and refuses single-page documents", () => {
  assert.deepEqual(splitEveryPage(3), [[0], [1], [2]]);
  assert.throws(() => splitEveryPage(1), /at least two pages/);
});

test("splits at fixed intervals and validates interval", () => {
  assert.deepEqual(splitAtInterval(7, 3), [[0, 1, 2], [3, 4, 5], [6]]);
  assert.throws(() => splitAtInterval(1, 1), /at least two pages/);
  assert.throws(() => splitAtInterval(5, 0), /positive integer/);
  assert.throws(() => splitAtInterval(5, 5), /smaller than page count/);
});
