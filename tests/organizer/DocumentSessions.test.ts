import assert from "node:assert/strict";
import test from "node:test";
import { DocumentSessions } from "../../src/organizer/DocumentSessions.ts";
import { actualImageStampBounds, sessionIsDirty, sessionStateKey, stampPageNumber, validateStampRange } from "../../src/organizer/StampRange.ts";

test("opens independent sessions and switches without replacing their state", () => {
  const sessions = new DocumentSessions<{ pages: number }>();
  sessions.open("a", { pages: 4 });
  sessions.open("b", { pages: 9 });
  assert.equal(sessions.active?.id, "b");
  sessions.activate("a");
  assert.deepEqual(sessions.active?.state, { pages: 4 });
  assert.deepEqual(sessions.all.map((entry) => entry.state.pages), [4, 9]);
});

test("session dirty key tracks persisted page edits but ignores view state", () => {
  const baseline = [{ doc: 0, source: 0, storedRotation: 0, rotation: 0 }];
  const original = sessionStateKey(baseline);
  assert.equal(sessionStateKey([...baseline]), original);
  assert.notEqual(sessionStateKey([{ ...baseline[0], rotation: 90 }]), original);
  assert.notEqual(sessionStateKey([{ ...baseline[0], crop: [1, 1, 1, 1] }]), original);
  assert.notEqual(sessionStateKey([{ ...baseline[0], stamps: [{ text: "x", opacity: .5, rotation: 0, x: 1, y: 1, size: 12, font: "Helvetica", behind: false }] }]), original);
  assert.equal(sessionIsDirty(baseline, original), false);
  assert.equal(sessionIsDirty([{ ...baseline[0], rotation: 90 }], original), true);
});

test("validates stamp range, page-number offset, and proportional image scale", () => {
  validateStampRange(2, 5, 8);
  assert.throws(() => validateStampRange(0, 5, 8), /valid page range/);
  assert.throws(() => validateStampRange(6, 5, 8), /valid page range/);
  assert.equal(stampPageNumber(0, 7), 7);
  assert.equal(stampPageNumber(4, 7), 11);
  assert.deepEqual(actualImageStampBounds(1200, 800, 25), { width: 300, height: 200 });
});

test("closing active session selects neighbor and closing last clears active", () => {
  const sessions = new DocumentSessions<number>();
  sessions.open("a", 1);
  sessions.open("b", 2);
  sessions.open("c", 3);
  assert.equal(sessions.close("b").active?.id, "c");
  assert.equal(sessions.close("c").active?.id, "a");
  assert.equal(sessions.close("a").active, null);
});

test("closing a non-active dirty session preserves active session and its state", () => {
  const sessions = new DocumentSessions<{ value: number }>();
  sessions.open("dirty", { value: 1 });
  sessions.open("active", { value: 7 });
  const result = sessions.close("dirty");
  assert.equal(result.closed.id, "dirty");
  assert.equal(result.active?.id, "active");
  assert.equal(result.active?.state.value, 7);
});
