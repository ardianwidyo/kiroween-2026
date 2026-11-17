import Ajv2020, { type ErrorObject } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import rawSchema from '../../../../packages/pipe-schema/pipe.schema.json';
import type { Pipe } from './pipe.generated';

export type { Pipe };
export type PipeNode = Pipe['nodes'][number];
export type NodeType = PipeNode['type'];
export type AjvError = ErrorObject;

const NODE_DEFS: Readonly<Record<NodeType, string>> = {
  'source.feed': 'SourceFeedNode',
  'source.json': 'SourceJsonNode',
  'source.csv': 'SourceCsvNode',
  filter: 'FilterNode',
  sort: 'SortNode',
  dedupe: 'DedupeNode',
  limit: 'LimitNode',
  map: 'MapNode',
  merge: 'MergeNode',
  output: 'OutputNode',
};

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const compiledPipeValidator = ajv.compile(rawSchema);

const envelopeSchema = structuredClone(rawSchema) as Record<string, unknown>;
if (typeof envelopeSchema['properties'] === 'object' && envelopeSchema['properties'] !== null) {
  const props = envelopeSchema['properties'] as Record<string, unknown>;
  if (typeof props['nodes'] === 'object' && props['nodes'] !== null) {
    (props['nodes'] as Record<string, unknown>)['items'] = { type: 'object' };
  }
}
delete envelopeSchema['$id'];
const compiledEnvelopeValidator = ajv.compile(envelopeSchema);

const compiledNodeValidators = Object.fromEntries(
  (Object.entries(NODE_DEFS) as [NodeType, string][]).map(([type, defName]) => {
    const subSchema = {
      $schema: rawSchema.$schema,
      $ref: `#/$defs/${defName}`,
      $defs: rawSchema.$defs,
    };
    return [type, ajv.compile(subSchema)];
  }),
) as Record<NodeType, ReturnType<typeof ajv.compile>>;

export function validatePipe(doc: unknown): AjvError[] {
  const errors: AjvError[] = [];
  if (!compiledEnvelopeValidator(doc) && compiledEnvelopeValidator.errors) {
    errors.push(...compiledEnvelopeValidator.errors);
  }

  if (
    typeof doc === 'object' &&
    doc !== null &&
    Array.isArray((doc as Record<string, unknown>)['nodes'])
  ) {
    const nodes = (doc as Record<string, unknown>)['nodes'] as unknown[];
    nodes.forEach((node, index) => {
      const base = `/nodes/${index}`;
      if (typeof node !== 'object' || node === null || Array.isArray(node)) {
        errors.push({
          keyword: 'type',
          instancePath: base,
          schemaPath: '#/properties/nodes/items/type',
          params: { type: 'object' },
          message: `Node #${index + 1} must be an object`,
        });
        return;
      }
      const nodeObj = node as Record<string, unknown>;
      const nodeType = nodeObj['type'];
      if (typeof nodeType !== 'string' || !(nodeType in NODE_DEFS)) {
        const allowed = Object.keys(NODE_DEFS).join(', ');
        const name = typeof nodeObj['id'] === 'string' ? nodeObj['id'] : `#${index + 1}`;
        errors.push({
          keyword: 'enum',
          instancePath: `${base}/type`,
          schemaPath: '#/properties/nodes/items/oneOf',
          params: { allowedValues: Object.keys(NODE_DEFS) },
          message: `Node '${name}' has an unknown type ${JSON.stringify(nodeType)}. Allowed types: ${allowed}`,
        });
        return;
      }
      const validator = compiledNodeValidators[nodeType as NodeType];
      if (!validator(node) && validator.errors) {
        for (const err of validator.errors) {
          if (err.keyword === 'if' || err.keyword === 'anyOf' || err.keyword === 'oneOf') {
            continue;
          }
          errors.push({
            ...err,
            instancePath: `${base}${err.instancePath}`,
          });
        }
      }
    });
  } else if (!compiledPipeValidator(doc) && compiledPipeValidator.errors) {
    return [...compiledPipeValidator.errors];
  }

  return errors;
}

export function validateNode(node: unknown): AjvError[] {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return [
      {
        keyword: 'type',
        instancePath: '',
        schemaPath: '#/type',
        params: { type: 'object' },
        message: 'Node must be an object',
      },
    ];
  }
  const nodeObj = node as Record<string, unknown>;
  const nodeType = nodeObj['type'];
  if (typeof nodeType !== 'string' || !(nodeType in NODE_DEFS)) {
    return [
      {
        keyword: 'enum',
        instancePath: '/type',
        schemaPath: '#/type',
        params: { allowedValues: Object.keys(NODE_DEFS) },
        message: `Unknown node type ${String(nodeType)}`,
      },
    ];
  }
  const validator = compiledNodeValidators[nodeType as NodeType];
  if (!validator(node) && validator.errors) {
    return validator.errors.filter(
      (e) => e.keyword !== 'if' && e.keyword !== 'anyOf' && e.keyword !== 'oneOf',
    );
  }
  return [];
}

export interface FieldMetadata {
  readonly label: string;
  readonly description: string;
  readonly enum?: readonly string[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly maxLength?: number;
  readonly default?: unknown;
}

function resolvePointer(root: unknown, pointer: string): Record<string, unknown> | undefined {
  const clean = pointer.startsWith('#/') ? pointer.slice(2) : pointer.replace(/^\//, '');
  const parts = clean.split('/').filter(Boolean);
  let current: unknown = root;
  for (const part of parts) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  if (typeof current !== 'object' || current === null) {
    return undefined;
  }
  const obj = current as Record<string, unknown>;
  if (typeof obj['$ref'] === 'string') {
    const refTarget = resolvePointer(root, obj['$ref']);
    if (refTarget) {
      return { ...refTarget, ...obj };
    }
  }
  return obj;
}

function humanizeFieldKey(key: string): string {
  const spaced = key.replace(/([A-Z])/g, ' $1');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function fieldMeta(pointer: string): FieldMetadata | undefined {
  const resolved = resolvePointer(rawSchema, pointer);
  if (!resolved) {
    return undefined;
  }
  const lastSegment = pointer.split('/').filter(Boolean).pop() ?? 'Field';
  const label =
    typeof resolved['title'] === 'string' ? resolved['title'] : humanizeFieldKey(lastSegment);
  const description = typeof resolved['description'] === 'string' ? resolved['description'] : '';

  const meta: {
    label: string;
    description: string;
    enum?: readonly string[];
    minimum?: number;
    maximum?: number;
    maxLength?: number;
    default?: unknown;
  } = {
    label,
    description,
  };

  if (Array.isArray(resolved['enum'])) {
    meta.enum = resolved['enum'].filter((v): v is string => typeof v === 'string');
  }
  if (typeof resolved['minimum'] === 'number') {
    meta.minimum = resolved['minimum'];
  }
  if (typeof resolved['maximum'] === 'number') {
    meta.maximum = resolved['maximum'];
  }
  if (typeof resolved['maxLength'] === 'number') {
    meta.maxLength = resolved['maxLength'];
  }
  if ('default' in resolved) {
    meta.default = resolved['default'];
  }

  return meta;
}
