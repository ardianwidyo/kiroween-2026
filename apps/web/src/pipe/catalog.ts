import type { NodeType } from './schema';

export type NodeKind = 'source' | 'operator' | 'output';

export type WidgetKind =
  'url' | 'text' | 'select' | 'number' | 'toggle' | 'keyValue' | 'opsList' | 'fieldMap';

export interface FieldSpec {
  readonly key: string;
  readonly widget: WidgetKind;
  readonly schemaPointer: string;
  readonly showWhen?: (config: Readonly<Record<string, unknown>>) => boolean;
}

export interface NodeCatalogEntry {
  readonly type: NodeType;
  readonly kind: NodeKind;
  readonly inputs: { readonly min: number; readonly max: number | null };
  readonly title: string;
  readonly blurb: string;
  readonly defaultConfig: Readonly<Record<string, unknown>>;
  readonly fields: readonly FieldSpec[];
}

export const CATALOG: Readonly<Record<NodeType, NodeCatalogEntry>> = {
  'source.feed': {
    type: 'source.feed',
    kind: 'source',
    inputs: { min: 0, max: 0 },
    title: 'RSS / Atom feed',
    blurb: 'Summon dispatches from an RSS or Atom syndicate.',
    defaultConfig: { url: '' },
    fields: [
      {
        key: 'url',
        widget: 'url',
        schemaPointer: '#/$defs/SourceFeedConfig/properties/url',
      },
    ],
  },
  'source.json': {
    type: 'source.json',
    kind: 'source',
    inputs: { min: 0, max: 0 },
    title: 'JSON feed',
    blurb: 'Conjure structured items from a JSON endpoint.',
    defaultConfig: { url: '' },
    fields: [
      {
        key: 'url',
        widget: 'url',
        schemaPointer: '#/$defs/SourceJsonConfig/properties/url',
      },
      {
        key: 'itemsPath',
        widget: 'text',
        schemaPointer: '#/$defs/SourceJsonConfig/properties/itemsPath',
      },
      {
        key: 'fields',
        widget: 'fieldMap',
        schemaPointer: '#/$defs/SourceJsonConfig/properties/fields',
      },
      {
        key: 'extraPaths',
        widget: 'keyValue',
        schemaPointer: '#/$defs/SourceJsonConfig/properties/extraPaths',
      },
    ],
  },
  'source.csv': {
    type: 'source.csv',
    kind: 'source',
    inputs: { min: 0, max: 0 },
    title: 'CSV ledger',
    blurb: 'Read rows from a remote comma-separated ledger.',
    defaultConfig: { url: '' },
    fields: [
      {
        key: 'url',
        widget: 'url',
        schemaPointer: '#/$defs/SourceCsvConfig/properties/url',
      },
      {
        key: 'delimiter',
        widget: 'text',
        schemaPointer: '#/$defs/SourceCsvConfig/properties/delimiter',
      },
      {
        key: 'fields',
        widget: 'fieldMap',
        schemaPointer: '#/$defs/SourceCsvConfig/properties/fields',
      },
    ],
  },
  filter: {
    type: 'filter',
    kind: 'operator',
    inputs: { min: 1, max: 1 },
    title: 'Filter',
    blurb: 'Banish items that fail yourwarding rule.',
    defaultConfig: { field: 'title', op: 'contains', value: '' },
    fields: [
      {
        key: 'field',
        widget: 'text',
        schemaPointer: '#/$defs/FilterConfig/properties/field',
      },
      {
        key: 'op',
        widget: 'select',
        schemaPointer: '#/$defs/FilterConfig/properties/op',
      },
      {
        key: 'value',
        widget: 'text',
        schemaPointer: '#/$defs/FilterConfig/properties/value',
        showWhen: (cfg) => cfg['op'] === 'contains' || cfg['op'] === 'regex',
      },
      {
        key: 'from',
        widget: 'text',
        schemaPointer: '#/$defs/FilterConfig/properties/from',
        showWhen: (cfg) => cfg['op'] === 'dateBetween',
      },
      {
        key: 'to',
        widget: 'text',
        schemaPointer: '#/$defs/FilterConfig/properties/to',
        showWhen: (cfg) => cfg['op'] === 'dateBetween',
      },
      {
        key: 'caseSensitive',
        widget: 'toggle',
        schemaPointer: '#/$defs/FilterConfig/properties/caseSensitive',
      },
      {
        key: 'negate',
        widget: 'toggle',
        schemaPointer: '#/$defs/FilterConfig/properties/negate',
      },
    ],
  },
  sort: {
    type: 'sort',
    kind: 'operator',
    inputs: { min: 1, max: 1 },
    title: 'Sort',
    blurb: 'Order spirits from newest to oldest or strongest to weakest.',
    defaultConfig: { field: 'published', direction: 'desc' },
    fields: [
      {
        key: 'field',
        widget: 'text',
        schemaPointer: '#/$defs/SortConfig/properties/field',
      },
      {
        key: 'direction',
        widget: 'select',
        schemaPointer: '#/$defs/SortConfig/properties/direction',
      },
    ],
  },
  dedupe: {
    type: 'dedupe',
    kind: 'operator',
    inputs: { min: 1, max: 1 },
    title: 'Dedupe',
    blurb: 'Keep only the first apparition of each value.',
    defaultConfig: { field: 'link' },
    fields: [
      {
        key: 'field',
        widget: 'text',
        schemaPointer: '#/$defs/DedupeConfig/properties/field',
      },
    ],
  },
  limit: {
    type: 'limit',
    kind: 'operator',
    inputs: { min: 1, max: 1 },
    title: 'Limit',
    blurb: 'Cap the procession to the first N items.',
    defaultConfig: { count: 10 },
    fields: [
      {
        key: 'count',
        widget: 'number',
        schemaPointer: '#/$defs/LimitConfig/properties/count',
      },
    ],
  },
  map: {
    type: 'map',
    kind: 'operator',
    inputs: { min: 1, max: 1 },
    title: 'Map fields',
    blurb: 'Rename, copy, set, or banish fields on every item.',
    defaultConfig: {
      ops: [{ rename: { from: 'summary', to: 'description' } }],
    },
    fields: [
      {
        key: 'ops',
        widget: 'opsList',
        schemaPointer: '#/$defs/MapConfig/properties/ops',
      },
    ],
  },
  merge: {
    type: 'merge',
    kind: 'operator',
    inputs: { min: 2, max: null },
    title: 'Merge',
    blurb: 'Gather two or more streams into a single chorus.',
    defaultConfig: {},
    fields: [],
  },
  output: {
    type: 'output',
    kind: 'output',
    inputs: { min: 1, max: 1 },
    title: 'Output',
    blurb: 'The final resurrection returned by the pipe.',
    defaultConfig: {},
    fields: [],
  },
};

export const NODE_TYPES: readonly NodeType[] = Object.keys(CATALOG) as NodeType[];
