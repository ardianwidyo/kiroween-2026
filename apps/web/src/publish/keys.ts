/**
 * Manage keys, kept only in this browser. Never copied to the draft, an export file, a log or a
 * URL. Every access is in try/catch: blocked storage reports `keyKept: false` and never throws.
 */
export const KEYS_STORAGE_KEY = 'phantom-pipes:keys:v1';

interface StoredKey {
  readonly manageKey: string;
  readonly publishedAt: string;
}

type KeyMap = Readonly<Record<string, StoredKey>>;

function isStoredKey(v: unknown): v is StoredKey {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Record<string, unknown>)['manageKey'] === 'string'
  );
}

/** The stored map, keeping only well-formed entries; anything unreadable counts as empty. */
function readMap(): KeyMap {
  try {
    const raw = window.localStorage.getItem(KEYS_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const entries = Object.entries(parsed).filter((entry): entry is [string, StoredKey] =>
      isStoredKey(entry[1]),
    );
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

function writeMap(map: KeyMap): boolean {
  try {
    window.localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export function saveKey(
  id: string,
  manageKey: string,
  publishedAt: string = new Date().toISOString(),
): { readonly keyKept: boolean } {
  return { keyKept: writeMap({ ...readMap(), [id]: { manageKey, publishedAt } }) };
}

export function readKey(id: string): string | null {
  const entry = Object.hasOwn(readMap(), id) ? readMap()[id] : undefined;
  return entry?.manageKey ?? null;
}

export function forgetKey(id: string): void {
  writeMap(Object.fromEntries(Object.entries(readMap()).filter(([key]) => key !== id)));
}
