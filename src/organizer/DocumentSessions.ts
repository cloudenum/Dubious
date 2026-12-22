export interface DocumentSession<T> {
  readonly id: string;
  readonly state: T;
}

export class DocumentSessions<T> {
  private entries: DocumentSession<T>[] = [];
  private selectedId: string | null = null;

  get active(): DocumentSession<T> | null {
    return this.entries.find((entry) => entry.id === this.selectedId) ?? null;
  }

  get all(): readonly DocumentSession<T>[] {
    return this.entries;
  }

  open(id: string, state: T): void {
    if (this.entries.some((entry) => entry.id === id)) throw new Error(`Duplicate session id: ${id}`);
    this.entries.push({ id, state });
    this.selectedId = id;
  }

  activate(id: string): void {
    if (!this.entries.some((entry) => entry.id === id)) throw new RangeError(`Unknown session: ${id}`);
    this.selectedId = id;
  }

  close(id: string): { closed: DocumentSession<T>; active: DocumentSession<T> | null } {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index < 0) throw new RangeError(`Unknown session: ${id}`);
    const [closed] = this.entries.splice(index, 1);
    if (this.selectedId === id) this.selectedId = this.entries[Math.min(index, this.entries.length - 1)]?.id ?? null;
    return { closed, active: this.active };
  }
}
