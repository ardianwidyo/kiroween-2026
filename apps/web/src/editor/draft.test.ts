import { describe, expect, it, vi } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import cyclePipe from '../../tests/fixtures/pipes/cycle.json';
import type { Pipe } from '../pipe/schema';
import {
  DRAFT_STORAGE_KEY,
  isStorageAvailable,
  loadDraft,
  parse,
  saveDraft,
  serialize,
} from './draft';

const examplePipe = graveyard as unknown as Pipe;

describe('Editor File envelope & draft storage (contracts/editor-file.md)', () => {
  it('serializes envelope with format "phantom-pipes.editor/v1", savedAt, pipe, layout, and settings', () => {
    const json = serialize({
      pipe: examplePipe,
      layout: { hn: { x: 10, y: 20 } },
      settings: { livePreview: false },
    });
    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed['format']).toBe('phantom-pipes.editor/v1');
    expect(typeof parsed['savedAt']).toBe('string');
    expect(parsed['pipe']).toEqual(examplePipe);
    expect(parsed['layout']).toEqual({ hn: { x: 10, y: 20 } });
    expect(parsed['settings']).toEqual({ livePreview: false });
  });

  it('parses both the envelope and a plain pipe document', () => {
    const envelopeJson = serialize({
      pipe: examplePipe,
      layout: { hn: { x: 12, y: 34 } },
      settings: { livePreview: false },
    });
    const rEnv = parse(envelopeJson);
    expect(rEnv.ok).toBe(true);
    if (rEnv.ok) {
      expect(rEnv.value.pipe).toEqual(examplePipe);
      expect(rEnv.value.layout).toEqual({ hn: { x: 12, y: 34 } });
      expect(rEnv.value.settings.livePreview).toBe(false);
    }

    const plainJson = JSON.stringify(examplePipe);
    const rPlain = parse(plainJson);
    expect(rPlain.ok).toBe(true);
    if (rPlain.ok) {
      expect(rPlain.value.pipe).toEqual(examplePipe);
      expect(rPlain.value.layout).toEqual({});
      expect(rPlain.value.settings.livePreview).toBe(true);
    }
  });

  it('refuses >256 KB, invalid JSON, unknown format, and pipe failing Ajv with specific node/type message', () => {
    const huge = 'x'.repeat(270_000);
    const rHuge = parse(huge);
    expect(rHuge.ok).toBe(false);

    const rBadJson = parse('not json at all');
    expect(rBadJson.ok).toBe(false);

    const rNewFormat = parse(
      JSON.stringify({
        format: 'phantom-pipes.editor/v99',
        savedAt: '2026-11-17T00:00:00Z',
        pipe: examplePipe,
        layout: {},
      }),
    );
    expect(rNewFormat).toEqual({
      ok: false,
      error: 'This file is from a newer Phantom Pipes',
    });

    const badNodePipe = {
      ...examplePipe,
      nodes: [
        { id: 'x', type: 'scrape', config: {} },
        { id: 'out', type: 'output', config: {} },
      ],
    };
    const rBadPipe = parse(JSON.stringify(badNodePipe));
    expect(rBadPipe.ok).toBe(false);
    if (!rBadPipe.ok) {
      expect(rBadPipe.error.toLowerCase()).toContain("node 'x' has an unknown type");
    }
  });

  it('drops layout keys that are not node ids and positions that are not finite numbers', () => {
    const raw = JSON.stringify({
      format: 'phantom-pipes.editor/v1',
      savedAt: '2026-11-17T00:00:00Z',
      pipe: examplePipe,
      layout: {
        hn: { x: 50, y: 60 },
        ghost: { x: 10, y: 10 },
        arxiv: { x: 'bad', y: null },
      },
    });
    const res = parse(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.layout).toEqual({ hn: { x: 50, y: 60 } });
    }
  });

  it('accepts a pipe with graph-rule problems (valid draft)', () => {
    const res = parse(JSON.stringify(cyclePipe));
    expect(res.ok).toBe(true);
  });

  describe('draft with unfinished fields (a source added from the palette, URL not typed yet)', () => {
    const unfinishedPipe: Pipe = {
      ...examplePipe,
      nodes: [
        ...examplePipe.nodes,
        { id: 'csv', type: 'source.csv', config: { url: '' } } as Pipe['nodes'][number],
      ],
    };

    it('restores the draft instead of discarding it', () => {
      // Arrange
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        serialize({ pipe: unfinishedPipe, layout: { csv: { x: 5, y: 6 } } }),
      );

      // Act
      const loaded = loadDraft();

      // Assert
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.pipe).toEqual(unfinishedPipe);
        expect(loaded.value.layout).toEqual({ csv: { x: 5, y: 6 } });
      }
    });

    it('still refuses the same pipe as an imported file', () => {
      const res = parse(JSON.stringify(unfinishedPipe));
      expect(res.ok).toBe(false);
    });

    it('still refuses a draft that is malformed, not just unfinished', () => {
      // Arrange: a filled-in URL that breaks the pattern is an error, not missing work
      const badUrlPipe: Pipe = {
        ...examplePipe,
        nodes: [
          ...examplePipe.nodes,
          { id: 'csv', type: 'source.csv', config: { url: 'ftp://x' } } as Pipe['nodes'][number],
        ],
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, serialize({ pipe: badUrlPipe, layout: {} }));

      // Act
      const loaded = loadDraft();

      // Assert
      expect(loaded.ok).toBe(false);
    });
  });

  it('handles storage access that throws and reports isStorageAvailable() = false', () => {
    expect(isStorageAvailable()).toBe(true);

    const saved = saveDraft({
      pipe: examplePipe,
      layout: { hn: { x: 1, y: 2 } },
      settings: { livePreview: true },
    });
    expect(saved).toBe(true);
    expect(window.localStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();

    const loaded = loadDraft();
    expect(loaded.ok).toBe(true);

    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(isStorageAvailable()).toBe(false);
    expect(
      saveDraft({
        pipe: examplePipe,
        layout: {},
        settings: { livePreview: true },
      }),
    ).toBe(false);

    spy.mockRestore();
  });
});
