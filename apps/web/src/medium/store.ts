import { create } from 'zustand';
import { useEditorStore } from '../editor/store';
import { initialState, reduce, type SummonEvent, type SummonState } from './machine';

export interface CatalogMarks {
  /** The editor's materialize token when the pipe was summoned. */
  readonly token: number;
  /** Source node id -> the address the medium chose from the catalog. */
  readonly nodes: ReadonlyMap<string, string>;
}

export interface MediumUiState {
  readonly machine: SummonState;
  readonly catalog: CatalogMarks | null;
  readonly announcement: string;
  readonly exampleId: string | null;

  dispatch: (event: SummonEvent) => void;
  setCatalogMarks: (marks: CatalogMarks | null) => void;
  announce: (text: string) => void;
  setExampleId: (id: string | null) => void;
}

export const useMediumStore = create<MediumUiState>()((set) => ({
  machine: initialState,
  catalog: null,
  announcement: '',
  exampleId: null,

  dispatch: (event) => {
    set((state) => {
      const machine = reduce(state.machine, event);
      return machine === state.machine ? state : { machine };
    });
  },
  setCatalogMarks: (catalog) => {
    set({ catalog });
  },
  announce: (announcement) => {
    set({ announcement });
  },
  setExampleId: (exampleId) => {
    set({ exampleId });
  },
}));

export function selectIsCatalogNode(catalog: CatalogMarks | null, nodeId: string): boolean {
  return catalog?.nodes.has(nodeId) ?? false;
}

function sourceUrl(config: unknown): string | undefined {
  if (typeof config !== 'object' || config === null) return undefined;
  const url = (config as Record<string, unknown>)['url'];
  return typeof url === 'string' ? url : undefined;
}

/**
 * Keep the "from the catalog" marks honest: a node loses its mark when it is deleted or its
 * address changes, and every mark goes when another document replaces the summoned one.
 */
export function startCatalogMarkSync(): () => void {
  return useEditorStore.subscribe((editor) => {
    const { catalog, setCatalogMarks } = useMediumStore.getState();
    if (catalog === null) return;
    if (editor.lastOrigin !== 'seance' || editor.materializeToken !== catalog.token) {
      setCatalogMarks(null);
      return;
    }
    const current = new Map(editor.pipe.nodes.map((node) => [node.id, sourceUrl(node.config)]));
    const kept = new Map([...catalog.nodes].filter(([id, url]) => current.get(id) === url));
    if (kept.size === catalog.nodes.size) return;
    setCatalogMarks(kept.size === 0 ? null : { token: catalog.token, nodes: kept });
  });
}
