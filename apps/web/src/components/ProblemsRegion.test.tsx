import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import type { Pipe } from '../pipe/schema';
import { ProblemsRegion } from './ProblemsRegion';

const examplePipe = graveyard as unknown as Pipe;

describe('ProblemsRegion', () => {
  beforeEach(() => {
    useRunStore.getState().reset();
    useEditorStore.getState().replaceDocument({ pipe: structuredClone(examplePipe), layout: {} });
  });

  it('renders service problems (source:"service") and selects the node when clicked', () => {
    useRunStore.getState().setRejected(
      [
        {
          code: 'invalid_regex',
          message: "Node 'ai': pattern is not valid RE2",
          nodeId: 'ai',
        },
      ],
      useEditorStore.getState().previewRevision,
    );

    render(<ProblemsRegion />);

    const btn = screen.getByRole('button', {
      name: /Node 'ai': pattern is not valid RE2/i,
    });
    expect(btn).toBeInTheDocument();

    fireEvent.click(btn);
    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: 'ai',
    });
  });
});
