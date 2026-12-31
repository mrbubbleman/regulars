/** localStorage as browsers behave: string values, a shared character limit, and a throw when it is passed. */
export class FakeStorage implements Storage {
  readonly #items = new Map<string, string>();
  constructor(private limit = 5_000_000) {}
  get length() {
    return this.#items.size;
  }
  get used() {
    return [...this.#items].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  }
  setLimit(limit: number) {
    this.limit = limit;
  }
  key(index: number) {
    return [...this.#items.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.#items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    const current = this.#items.get(key);
    const freed = current === undefined ? 0 : key.length + current.length;
    if (this.used - freed + key.length + value.length > this.limit) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    this.#items.set(key, value);
  }
  removeItem(key: string) {
    this.#items.delete(key);
  }
  clear() {
    this.#items.clear();
  }
  dump() {
    return Object.fromEntries(this.#items);
  }
}
