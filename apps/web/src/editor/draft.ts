import { validatePipe, type Pipe } from '../pipe/schema';
import type { Layout } from './layout';

export const EDITOR_FILE_FORMAT = 'phantom-pipes.editor/v1';
export const DRAFT_STORAGE_KEY = 'phantom-pipes:draft:v1';
export const MAX_FILE_BYTES = 256 * 1024;

export interface EditorSettings {
  readonly livePreview: boolean;
}

export interface PublishedMark {
  readonly id: string;
}

const PUBLISHED_ID = /^[a-z2-7]{12}$/;

export interface EditorFileEnvelope {
  readonly format: typeof EDITOR_FILE_FORMAT;
  readonly savedAt: string;
  readonly pipe: Pipe;
  readonly layout: Layout;
  readonly settings: EditorSettings;
  /** Only in the draft: which published copy this document has. Never in an export file. */
  readonly published?: PublishedMark;
}

export type ParseResult =
  | { readonly ok: true; readonly value: EditorFileEnvelope }
  | { readonly ok: false; readonly error: string };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function serialize(input: {
  readonly pipe: Pipe;
  readonly layout: Layout;
  readonly settings?: Partial<EditorSettings>;
  readonly savedAt?: string;
  readonly published?: PublishedMark;
}): string {
  const envelope: EditorFileEnvelope = {
    format: EDITOR_FILE_FORMAT,
    savedAt: input.savedAt ?? new Date().toISOString(),
    pipe: input.pipe,
    layout: input.layout,
    settings: {
      livePreview: input.settings?.livePreview ?? true,
    },
    ...(input.published ? { published: { id: input.published.id } } : {}),
  };
  return JSON.stringify(envelope, null, 2);
}

function cleanLayout(rawLayout: unknown, pipe: Pipe): Layout {
  if (!isObject(rawLayout)) {
    return {};
  }
  const validNodeIds = new Set(pipe.nodes.map((n) => n.id));
  const result: Record<string, { readonly x: number; readonly y: number }> = {};
  for (const [key, pos] of Object.entries(rawLayout)) {
    if (!validNodeIds.has(key) || !isObject(pos)) continue;
    const x = pos['x'];
    const y = pos['y'];
    if (
      typeof x === 'number' &&
      Number.isFinite(x) &&
      typeof y === 'number' &&
      Number.isFinite(y)
    ) {
      result[key] = { x, y };
    }
  }
  return result;
}

export function parse(rawText: string): ParseResult {
  const byteSize = new TextEncoder().encode(rawText).length;
  if (byteSize > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: 'Not a pipe file: file exceeds the 256 KB limit',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Not a pipe file: invalid JSON',
    };
  }

  if (!isObject(parsed)) {
    return {
      ok: false,
      error: 'Not a pipe file: root must be a JSON object',
    };
  }

  let rawPipe: unknown;
  let rawLayout: unknown = {};
  let rawSettings: unknown = {};
  let savedAt = new Date().toISOString();
  let rawPublished: unknown;

  if ('format' in parsed) {
    if (parsed['format'] !== EDITOR_FILE_FORMAT) {
      return {
        ok: false,
        error: 'This file is from a newer Phantom Pipes',
      };
    }
    rawPipe = parsed['pipe'];
    rawLayout = parsed['layout'];
    rawSettings = parsed['settings'];
    rawPublished = parsed['published'];
    if (typeof parsed['savedAt'] === 'string') {
      savedAt = parsed['savedAt'];
    }
  } else {
    rawPipe = parsed;
  }

  const ajvErrors = validatePipe(rawPipe);
  if (ajvErrors.length > 0) {
    const firstErr = ajvErrors[0]!;
    return {
      ok: false,
      error: `Not a pipe file: ${firstErr.message ?? 'invalid schema'}`,
    };
  }

  const pipe = rawPipe as Pipe;
  const layout = cleanLayout(rawLayout, pipe);
  const livePreview =
    isObject(rawSettings) && typeof rawSettings['livePreview'] === 'boolean'
      ? rawSettings['livePreview']
      : true;

  const publishedId = isObject(rawPublished) ? rawPublished['id'] : undefined;
  const published =
    typeof publishedId === 'string' && PUBLISHED_ID.test(publishedId)
      ? { published: { id: publishedId } }
      : {};

  return {
    ok: true,
    value: {
      format: EDITOR_FILE_FORMAT,
      savedAt,
      pipe,
      layout,
      settings: { livePreview },
      ...published,
    },
  };
}

export function isStorageAvailable(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const probeKey = '__phantom_pipes_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

export function saveDraft(input: {
  readonly pipe: Pipe;
  readonly layout: Layout;
  readonly settings?: Partial<EditorSettings>;
  readonly published?: PublishedMark;
}): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const json = serialize(input);
    window.localStorage.setItem(DRAFT_STORAGE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export type LoadDraftOutcome =
  | { readonly status: 'empty' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'corrupted'; readonly error: string }
  | { readonly status: 'ok'; readonly envelope: EditorFileEnvelope };

export function loadDraft(): ParseResult & { readonly empty?: boolean } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ok: false, error: 'Storage unavailable' };
    }
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw === null) {
      return { ok: false, error: 'No draft', empty: true };
    }
    return parse(raw);
  } catch {
    return { ok: false, error: 'Storage unavailable' };
  }
}
