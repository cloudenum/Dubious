import assert from "node:assert/strict";
import test from "node:test";
import { PageHistory } from "../../src/organizer/PageHistory.ts";
import type { OrganizerPage } from "../../src/organizer/PageModel.ts";

function page(source: number): OrganizerPage {
  return { doc: 0, source, storedRotation: 0, rotation: 0 };
}

test("undoes and redoes page snapshots", () => {
  const history = new PageHistory();
  const initial = [page(0)];
  history.record(initial);
  const changed = [page(0), page(1)];

  assert.deepEqual(history.undo(changed), initial);
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(initial), changed);
});

test("new edits discard redo and retain only configured history", () => {
  const history = new PageHistory(2);
  const first = [page(0)];
  const second = [page(1)];
  const third = [page(2)];
  const fourth = [page(3)];
  history.record(first);
  history.record(second);
  history.record(third);
  assert.deepEqual(history.undo(fourth), third);
  assert.deepEqual(history.undo(third), second);
  assert.equal(history.canUndo, false);
  history.record([page(4)]);
  assert.equal(history.canRedo, false);
});

test("retains 20 consecutive undo states and discards older entries", () => {
  const history = new PageHistory();
  for (let index = 0; index < 25; index += 1) history.record([page(index)]);
  let current = [page(99)];
  for (let index = 0; index < 20; index += 1) {
    const previous = history.undo(current);
    assert.ok(previous);
    current = previous;
  }
  assert.equal(history.canUndo, false);
  assert.equal(current[0].source, 5);
});
