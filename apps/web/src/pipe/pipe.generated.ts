/* eslint-disable */
/**
 * GENERATED, do not edit by hand.
 * Run `npm run gen:types` to regenerate from packages/pipe-schema/pipe.schema.json.
 */

/**
 * Unique node name inside the pipe: starts with a letter, then letters, digits, underscore or hyphen, at most 40 characters.
 */
export type NodeId = string;
/**
 * Optional display name shown to users and in error messages.
 */
export type NodeLabel = string;
/**
 * Public http or https address. Private, local and internal addresses are refused when the pipe runs.
 */
export type Url = string;
/**
 * Keeps items matching one rule on one field. Items missing the field never match.
 */
export type FilterConfig = {
  [k: string]: unknown;
} & {
  [k: string]: unknown;
} & {
  field: FieldName;
  /**
   * contains: text contains value (case-insensitive by default). regex: RE2 pattern matches anywhere (no backreferences or lookaround). dateBetween: the field's date lies between from and to.
   */
  op: 'contains' | 'regex' | 'dateBetween';
  /**
   * Text or pattern. Required for contains and regex.
   */
  value?: string;
  /**
   * dateBetween only: inclusive start, an ISO 8601 date-time or a relative duration such as '-P3D' (3 days before the run).
   */
  from?: string;
  /**
   * dateBetween only: inclusive end, same formats as 'from'.
   */
  to?: string;
  /**
   * Match upper and lower case differently.
   */
  caseSensitive?: boolean;
  /**
   * Keep the items that do NOT match.
   */
  negate?: boolean;
};
/**
 * Name of an item field: title, link, published, summary, or any extra field.
 */
export type FieldName = string;

/**
 * A Phantom Pipes pipe: a directed acyclic graph of nodes. Source nodes fetch items from the web, operator nodes transform item lists, and exactly one output node returns the final list. Edges point from the node that produces items to the node that consumes them.
 */
export interface Pipe {
  /**
   * Format version. Always 1.
   */
  schemaVersion: 1;
  /**
   * URL-safe slug: lowercase letters, digits and hyphens, at most 64 characters.
   */
  id: string;
  /**
   * Short human-readable name of the pipe.
   */
  name: string;
  /**
   * One or two sentences about what the pipe does.
   */
  description?: string;
  /**
   * True only for the built-in example pipes.
   */
  example?: boolean;
  /**
   * All nodes of the pipe. Node ids must be unique.
   *
   * @minItems 1
   * @maxItems 50
   */
  nodes: [
    (
      | SourceFeedNode
      | SourceJsonNode
      | SourceCsvNode
      | FilterNode
      | SortNode
      | DedupeNode
      | LimitNode
      | MapNode
      | MergeNode
      | OutputNode
    ),
    ...(
      | SourceFeedNode
      | SourceJsonNode
      | SourceCsvNode
      | FilterNode
      | SortNode
      | DedupeNode
      | LimitNode
      | MapNode
      | MergeNode
      | OutputNode
    )[]
  ];
  /**
   * Connections between nodes. The order of edges into a merge node is the order of its inputs.
   *
   * @maxItems 100
   */
  edges: Edge[];
}
/**
 * Fetches an RSS or Atom feed. Has no inputs.
 */
export interface SourceFeedNode {
  id: NodeId;
  type: 'source.feed';
  label?: NodeLabel;
  config: SourceFeedConfig;
}
export interface SourceFeedConfig {
  url: Url;
}
/**
 * Fetches a JSON document and turns an array in it into items. Has no inputs.
 */
export interface SourceJsonNode {
  id: NodeId;
  type: 'source.json';
  label?: NodeLabel;
  config: SourceJsonConfig;
}
export interface SourceJsonConfig {
  url: Url;
  /**
   * Dotted path to the array of records, for example 'data.items'. Omit when the document itself is the array.
   */
  itemsPath?: string;
  fields?: FieldMap;
  /**
   * Lifts nested values into flat extra fields: { newFieldName: 'dotted.path.in.record' }.
   */
  extraPaths?: {
    [k: string]: string;
  };
}
/**
 * Where each standard item field comes from in the source record. Omitted entries use the same-named key or column.
 */
export interface FieldMap {
  /**
   * Key or column holding the title.
   */
  title?: string;
  /**
   * Key or column holding the link.
   */
  link?: string;
  /**
   * Key or column holding the published date.
   */
  published?: string;
  /**
   * Key or column holding the summary.
   */
  summary?: string;
}
/**
 * Fetches a CSV file with a header row and turns each row into an item. Has no inputs.
 */
export interface SourceCsvNode {
  id: NodeId;
  type: 'source.csv';
  label?: NodeLabel;
  config: SourceCsvConfig;
}
export interface SourceCsvConfig {
  url: Url;
  /**
   * Single-character column separator.
   */
  delimiter?: string;
  fields?: FieldMap;
}
/**
 * Keeps only the items matching a rule. Exactly one input.
 */
export interface FilterNode {
  id: NodeId;
  type: 'filter';
  label?: NodeLabel;
  config: FilterConfig;
}
/**
 * Orders items by one field. Items missing the field go last. Exactly one input.
 */
export interface SortNode {
  id: NodeId;
  type: 'sort';
  label?: NodeLabel;
  config: SortConfig;
}
export interface SortConfig {
  field: FieldName;
  /**
   * asc: smallest or oldest first. desc: largest or newest first.
   */
  direction: 'asc' | 'desc';
}
/**
 * Removes items whose value for a field was already seen, keeping the first. Exactly one input.
 */
export interface DedupeNode {
  id: NodeId;
  type: 'dedupe';
  label?: NodeLabel;
  config: DedupeConfig;
}
export interface DedupeConfig {
  field: FieldName;
}
/**
 * Keeps only the first N items. Exactly one input.
 */
export interface LimitNode {
  id: NodeId;
  type: 'limit';
  label?: NodeLabel;
  config: LimitConfig;
}
export interface LimitConfig {
  /**
   * Number of items to keep from the start of the list.
   */
  count: number;
}
/**
 * Renames, copies, sets or removes fields on every item. Exactly one input.
 */
export interface MapNode {
  id: NodeId;
  type: 'map';
  label?: NodeLabel;
  config: MapConfig;
}
export interface MapConfig {
  /**
   * Operations applied in order to every item.
   *
   * @minItems 1
   * @maxItems 20
   */
  ops:
    | [RenameOp | CopyOp | SetOp | RemoveOp]
    | [RenameOp | CopyOp | SetOp | RemoveOp, RenameOp | CopyOp | SetOp | RemoveOp]
    | [RenameOp | CopyOp | SetOp | RemoveOp, RenameOp | CopyOp | SetOp | RemoveOp, RenameOp | CopyOp | SetOp | RemoveOp]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ]
    | [
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp,
        RenameOp | CopyOp | SetOp | RemoveOp
      ];
}
export interface RenameOp {
  /**
   * Moves a field to a new name.
   */
  rename: {
    from: FieldName;
    to: FieldName;
  };
}
export interface CopyOp {
  /**
   * Copies a field to a new name, keeping the original.
   */
  copy: {
    from: FieldName;
    to: FieldName;
  };
}
export interface SetOp {
  /**
   * Sets a field to a fixed value on every item.
   */
  set: {
    field: FieldName;
    /**
     * The fixed value.
     */
    value: string | number | boolean | null;
  };
}
export interface RemoveOp {
  /**
   * Removes a field.
   */
  remove: {
    field: FieldName;
  };
}
/**
 * Combines the items of two or more inputs, in input order, without removing duplicates.
 */
export interface MergeNode {
  id: NodeId;
  type: 'merge';
  label?: NodeLabel;
  config: MergeConfig;
}
/**
 * No settings.
 */
export interface MergeConfig {}
/**
 * The result of the pipe. A pipe has exactly one output node, with exactly one input.
 */
export interface OutputNode {
  id: NodeId;
  type: 'output';
  label?: NodeLabel;
  config: OutputConfig;
}
/**
 * No settings.
 */
export interface OutputConfig {}
/**
 * Items flow from node 'from' into node 'to'.
 */
export interface Edge {
  from: NodeId;
  to: NodeId;
}
