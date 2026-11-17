import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { beforeEach, describe, expect, it } from 'vitest';
import graveyard from '../../../../packages/pipe-schema/examples/graveyard-shift-ai-news.json';
import { useEditorStore } from '../editor/store';
import { useRunStore } from '../run/store';
import type { Pipe } from '../pipe/schema';
import { TombstoneCard } from './TombstoneCard';
import { SidePanel } from './panel/SidePanel';
import { PipeNodeCard } from './canvas/PipeNode';

const examplePipe = graveyard as unknown as Pipe;

describe('TombstoneCard & Exorcise', () => {
  beforeEach(() => {
    useRunStore.getState().reset();
    useEditorStore.getState().replaceDocument({ pipe: structuredClone(examplePipe), layout: {} });
  });

  it('shows message and hint as text, and clicking Exorcise selects the node and focuses the target field in SidePanel', () => {
    render(
      <div>
        <TombstoneCard
          nodeId="hn"
          nodeType="source.feed"
          label="Hacker News"
          typeTitle="RSS / Atom feed"
          message="Source 'Hacker News' returned 404 Not Found"
          hint="Check that the URL is spelled right and still exists."
          code="http_status"
        />
        <SidePanel />
      </div>,
    );

    expect(screen.getByText("Source 'Hacker News' returned 404 Not Found")).toBeInTheDocument();
    expect(
      screen.getByText('Check that the URL is spelled right and still exists.'),
    ).toBeInTheDocument();

    const exorciseBtn = screen.getByRole('button', { name: 'Exorcise' });
    fireEvent.click(exorciseBtn);

    expect(useEditorStore.getState().selection).toEqual({
      kind: 'node',
      id: 'hn',
    });

    const urlInput = screen.getByLabelText('Url');
    expect(document.activeElement).toBe(urlInput);
  });

  it('renders a starved node naming its upstream node ("No input — Hacker News is cursed")', () => {
    render(
      <ReactFlowProvider>
        <PipeNodeCard
          data={{
            nodeId: 'ai',
            nodeType: 'filter',
            label: 'Mentions AI',
            displayStatus: 'starved',
            badge: 'No input — Hacker News is cursed',
            effect: 'none',
            count: 0,
            truncated: false,
            stale: false,
            materialize: false,
          }}
          selected={false}
        />
      </ReactFlowProvider>,
    );

    expect(screen.getByText('No input — Hacker News is cursed')).toBeInTheDocument();
  });
});
