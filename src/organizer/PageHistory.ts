import type { OrganizerPage } from "./PageModel.ts";
import { FeatureHistory } from "./FeatureHistory.ts";

export class PageHistory {
  private readonly history: FeatureHistory<OrganizerPage[] | "closed">;

  constructor(limit = 20) {
    this.history = new FeatureHistory(limit);
  }

  get canUndo(): boolean { return this.history.canUndo; }

  get canRedo(): boolean { return this.history.canRedo; }

  record(pages: readonly OrganizerPage[] | null): void {
    this.history.record(pages?.map((page) => ({ ...page })) ?? "closed");
  }

  undo(current: readonly OrganizerPage[]): OrganizerPage[] | "closed" | null {
    const previous = this.history.undo(current.map((page) => ({ ...page })));
    if (previous === null) return null;
    return previous;
  }

  redo(current: readonly OrganizerPage[]): OrganizerPage[] | "closed" | null {
    const next = this.history.redo(current.map((page) => ({ ...page })));
    if (next === null) return null;
    return next;
  }

  clear(): void { this.history.clear(); }
}
