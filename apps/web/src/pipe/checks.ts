import { CATALOG } from './catalog';
import { validatePipe, type NodeType } from './schema';

export type ProblemSource = 'local' | 'service';

export interface EditorProblem {
  readonly source: ProblemSource;
  readonly code: string;
  readonly message: string;
  readonly nodeId?: string;
  readonly edge?: { readonly from: string; readonly to: string };
  readonly path?: string;
  readonly field?: string;
}

const MAX_BYTES = 256 * 1024;
const MAX_SOURCES = 10;
const REFERENCE_NOW_MS = Date.UTC(2000, 0, 1, 0, 0, 0);

const DURATION_RE = /^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;
const ISO_DATETIME_RE =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function isRelativeBound(text: string): boolean {
  return DURATION_RE.test(text.trim());
}

function parseBoundMs(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const durMatch = DURATION_RE.exec(trimmed);
  if (durMatch) {
    const [, neg, w, d, h, m, s] = durMatch;
    if (!w && !d && !h && !m && !s) {
      return null;
    }
    const deltaMs =
      ((Number(w ?? 0) * 7 + Number(d ?? 0)) * 86400 +
        Number(h ?? 0) * 3600 +
        Number(m ?? 0) * 60 +
        Number(s ?? 0)) *
      1000;
    return neg ? REFERENCE_NOW_MS - deltaMs : REFERENCE_NOW_MS + deltaMs;
  }
  if (!ISO_DATETIME_RE.test(trimmed)) {
    return null;
  }
  const normalized =
    trimmed.includes('T') || trimmed.includes(' ')
      ? trimmed.replace(' ', 'T')
      : `${trimmed}T00:00:00Z`;
  const withTz = /Z|[+-]\d{2}:?\d{2}$/.test(normalized) ? normalized : `${normalized}Z`;
  const ms = Date.parse(withTz);
  return Number.isNaN(ms) ? null : ms;
}

export function findCycleIn(
  nodeIds: readonly string[],
  edges: readonly (readonly [string, string])[],
): string[] | null {
  const known = new Set(nodeIds);
  const successors = new Map<string, string[]>();
  for (const id of nodeIds) {
    successors.set(id, []);
  }
  for (const [from, to] of edges) {
    if (known.has(from) && known.has(to)) {
      successors.get(from)?.push(to);
    }
  }

  const done = new Set<string>();
  for (const start of nodeIds) {
    if (done.has(start)) continue;
    const path: string[] = [start];
    const onPath = new Set<string>([start]);
    const stack: { list: string[]; idx: number }[] = [
      { list: successors.get(start) ?? [], idx: 0 },
    ];

    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      let advanced = false;
      while (top.idx < top.list.length) {
        const nxt = top.list[top.idx]!;
        top.idx += 1;
        if (onPath.has(nxt)) {
          return path.slice(path.indexOf(nxt));
        }
        if (!done.has(nxt)) {
          path.push(nxt);
          onPath.add(nxt);
          stack.push({ list: successors.get(nxt) ?? [], idx: 0 });
          advanced = true;
          break;
        }
      }
      if (!advanced) {
        const finished = path.pop()!;
        onPath.delete(finished);
        done.add(finished);
        stack.pop();
      }
    }
  }
  return null;
}

function isRegexMaxLengthError(doc: unknown, instancePath: string, keyword: string): boolean {
  if (keyword !== 'maxLength') return false;
  const match = /^\/nodes\/(\d+)\/config\/value$/.exec(instancePath);
  if (!match) return false;
  const idx = Number(match[1]);
  if (typeof doc !== 'object' || doc === null) return false;
  const nodes = (doc as Record<string, unknown>)['nodes'];
  if (!Array.isArray(nodes)) return false;
  const node = nodes[idx] as Record<string, unknown> | undefined;
  const cfg = node?.['config'] as Record<string, unknown> | undefined;
  return node?.['type'] === 'filter' && cfg?.['op'] === 'regex';
}

export function runLocalChecks(pipe: unknown): EditorProblem[] {
  const problems: EditorProblem[] = [];

  try {
    const serialized = JSON.stringify(pipe);
    if (new TextEncoder().encode(serialized).length > MAX_BYTES) {
      problems.push({
        source: 'local',
        code: 'too_large',
        message: 'This pipe is too heavy to summon — remove some nodes',
      });
    }
  } catch {
    // ignore serialization error
  }

  const ajvErrors = validatePipe(pipe);
  const rawNodes =
    typeof pipe === 'object' &&
    pipe !== null &&
    Array.isArray((pipe as Record<string, unknown>)['nodes'])
      ? ((pipe as Record<string, unknown>)['nodes'] as unknown[])
      : [];

  const seenSchemaPaths = new Set<string>();
  for (const err of ajvErrors) {
    const path = err.instancePath || '/';
    if (isRegexMaxLengthError(pipe, path, err.keyword)) {
      continue;
    }
    const nodeMatch = /^\/nodes\/(\d+)/.exec(path);
    let nodeId: string | undefined;
    if (nodeMatch) {
      const idx = Number(nodeMatch[1]);
      const n = rawNodes[idx];
      if (
        typeof n === 'object' &&
        n !== null &&
        typeof (n as Record<string, unknown>)['id'] === 'string'
      ) {
        nodeId = (n as Record<string, unknown>)['id'] as string;
      }
    }
    const dedupeKey = `${nodeId ?? ''}:${path}:${err.message ?? ''}`;
    if (seenSchemaPaths.has(dedupeKey)) continue;
    seenSchemaPaths.add(dedupeKey);

    const problem: EditorProblem = {
      source: 'local',
      code: 'schema',
      message: nodeId
        ? `Node '${nodeId}': ${err.message ?? 'invalid value'}`
        : `${err.message ?? 'Invalid pipe schema'} (at ${path})`,
      path,
      ...(nodeId !== undefined ? { nodeId } : {}),
    };
    problems.push(problem);
  }

  if (typeof pipe !== 'object' || pipe === null) {
    return problems;
  }

  const doc = pipe as Record<string, unknown>;
  const validNodes: { id: string; type: string; config?: Record<string, unknown> }[] = [];
  if (Array.isArray(doc['nodes'])) {
    for (const n of doc['nodes']) {
      if (
        typeof n === 'object' &&
        n !== null &&
        typeof (n as Record<string, unknown>)['id'] === 'string' &&
        typeof (n as Record<string, unknown>)['type'] === 'string'
      ) {
        const obj = n as Record<string, unknown>;
        const cfg =
          typeof obj['config'] === 'object' && obj['config'] !== null
            ? (obj['config'] as Record<string, unknown>)
            : undefined;
        validNodes.push({
          id: obj['id'] as string,
          type: obj['type'] as string,
          ...(cfg !== undefined ? { config: cfg } : {}),
        });
      }
    }
  }

  const validEdges: [string, string][] = [];
  if (Array.isArray(doc['edges'])) {
    for (const e of doc['edges']) {
      if (
        typeof e === 'object' &&
        e !== null &&
        typeof (e as Record<string, unknown>)['from'] === 'string' &&
        typeof (e as Record<string, unknown>)['to'] === 'string'
      ) {
        const obj = e as Record<string, unknown>;
        validEdges.push([obj['from'] as string, obj['to'] as string]);
      }
    }
  }

  // duplicate_node
  const idCounts = new Map<string, number>();
  for (const n of validNodes) {
    idCounts.set(n.id, (idCounts.get(n.id) ?? 0) + 1);
  }
  for (const [id, count] of idCounts.entries()) {
    if (count > 1) {
      problems.push({
        source: 'local',
        code: 'duplicate_node',
        message: `${count} nodes are named '${id}'; names must be unique`,
        nodeId: id,
      });
    }
  }

  // Unique nodes keeping first occurrence order (same as backend validate.py)
  const seenNodeIds = new Set<string>();
  const uniqueNodes: typeof validNodes = [];
  for (const n of validNodes) {
    if (!seenNodeIds.has(n.id)) {
      seenNodeIds.add(n.id);
      uniqueNodes.push(n);
    }
  }

  const knownIds = new Set(idCounts.keys());
  const cleanEdges: [string, string][] = [];
  const seenEdges = new Set<string>();

  for (const [source, target] of validEdges) {
    const missing: string[] = [];
    if (!knownIds.has(source)) missing.push(source);
    if (!knownIds.has(target)) missing.push(target);
    for (const end of missing) {
      problems.push({
        source: 'local',
        code: 'unknown_node',
        message: `Connection ${source} -> ${target} points at '${end}', which does not exist`,
        nodeId: end,
        edge: { from: source, to: target },
      });
    }
    if (missing.length > 0) continue;

    if (source === target) {
      problems.push({
        source: 'local',
        code: 'self_loop',
        message: `Node '${source}' is connected to itself`,
        nodeId: source,
        edge: { from: source, to: target },
      });
    } else {
      const edgeKey = `${source}->${target}`;
      if (seenEdges.has(edgeKey)) {
        problems.push({
          source: 'local',
          code: 'duplicate_edge',
          message: `The connection ${source} -> ${target} appears more than once`,
          edge: { from: source, to: target },
        });
      } else {
        seenEdges.add(edgeKey);
        cleanEdges.push([source, target]);
      }
    }
  }

  // cycle
  const cycle = findCycleIn(
    uniqueNodes.map((n) => n.id),
    cleanEdges,
  );
  if (cycle !== null && cycle.length > 0) {
    const first = cycle[0]!;
    problems.push({
      source: 'local',
      code: 'cycle',
      message: `Nodes form a loop: ${[...cycle, first].join(' -> ')}`,
      nodeId: first,
    });
  }

  // arity
  const incomingCounts = new Map<string, number>();
  for (const [, target] of cleanEdges) {
    incomingCounts.set(target, (incomingCounts.get(target) ?? 0) + 1);
  }
  for (const node of uniqueNodes) {
    if (!(node.type in CATALOG)) continue;
    const entry = CATALOG[node.type as NodeType];
    const count = incomingCounts.get(node.id) ?? 0;
    if (entry.inputs.min === 0 && entry.inputs.max === 0) {
      if (count > 0) {
        problems.push({
          source: 'local',
          code: 'arity',
          message: `Source '${node.id}' cannot have inputs, but it has ${count}`,
          nodeId: node.id,
        });
      }
    } else if (entry.inputs.max === null) {
      if (count < entry.inputs.min) {
        problems.push({
          source: 'local',
          code: 'arity',
          message: `Merge '${node.id}' needs at least ${entry.inputs.min} inputs, but it has ${count}`,
          nodeId: node.id,
        });
      }
    } else if (count !== entry.inputs.min) {
      problems.push({
        source: 'local',
        code: 'arity',
        message: `Node '${node.id}' (${node.type}) needs exactly ${entry.inputs.min} input, but it has ${count}`,
        nodeId: node.id,
      });
    }
  }

  // too_many_sources
  const sourceCount = uniqueNodes.filter((n) => n.type.startsWith('source.')).length;
  if (sourceCount > MAX_SOURCES) {
    problems.push({
      source: 'local',
      code: 'too_many_sources',
      message: `A pipe can have at most ${MAX_SOURCES} sources, but this one has ${sourceCount}`,
    });
  }

  // output_count
  const outputCount = validNodes.filter((n) => n.type === 'output').length;
  if (outputCount !== 1) {
    problems.push({
      source: 'local',
      code: 'output_count',
      message: `A pipe needs exactly one output node, but this one has ${outputCount}`,
    });
  }

  // invalid_date (no regex compilation per research R5)
  for (let i = 0; i < validNodes.length; i += 1) {
    const node = validNodes[i]!;
    if (node.type !== 'filter' || !node.config) continue;
    if (node.config['op'] !== 'dateBetween') continue;

    const parsedBounds: { from?: number; to?: number } = {};
    for (const key of ['from', 'to'] as const) {
      const val = node.config[key];
      if (typeof val !== 'string') continue;
      const ms = parseBoundMs(val);
      if (ms === null) {
        problems.push({
          source: 'local',
          code: 'invalid_date',
          message: `Node '${node.id}': '${key}' ('${val}') must be an ISO 8601 date-time or a duration such as '-P3D'`,
          nodeId: node.id,
          path: `/nodes/${i}/config/${key}`,
        });
      } else {
        parsedBounds[key] = ms;
      }
    }

    if (
      parsedBounds.from !== undefined &&
      parsedBounds.to !== undefined &&
      typeof node.config['from'] === 'string' &&
      typeof node.config['to'] === 'string'
    ) {
      const sameKind = isRelativeBound(node.config['from']) === isRelativeBound(node.config['to']);
      if (sameKind && parsedBounds.from > parsedBounds.to) {
        problems.push({
          source: 'local',
          code: 'invalid_date',
          message: `Node '${node.id}': 'from' must not be later than 'to'`,
          nodeId: node.id,
          path: `/nodes/${i}/config/from`,
        });
      }
    }
  }

  return problems;
}
