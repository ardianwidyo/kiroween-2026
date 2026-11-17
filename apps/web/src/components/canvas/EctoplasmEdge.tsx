import { BaseEdge, getBezierPath, type EdgeProps } from '@xyflow/react';

export interface EctoplasmEdgeData extends Record<string, unknown> {
  readonly flowing: boolean;
}

export function EctoplasmEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const flowing = Boolean((data as EctoplasmEdgeData | undefined)?.flowing);

  return (
    <BaseEdge
      id={id}
      path={edgePath}
      className={flowing ? 'ectoplasm-edge' : 'stroke-mist/50 stroke-[1.5px]'}
    />
  );
}
