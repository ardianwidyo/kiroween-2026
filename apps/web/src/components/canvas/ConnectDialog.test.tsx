import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pipe } from '../../pipe/schema';
import { autoLayout } from '../../editor/layout';
import { useEditorStore } from '../../editor/store';
import { ConnectDialog } from './ConnectDialog';

const testPipe: Pipe = {
  schemaVersion: 1,
  id: 'connect-test',
  name: 'Connect Test',
  nodes: [
    {
      id: 'src',
      type: 'source.feed',
      label: 'Feed Source',
      config: { url: 'https://example.com/feed.xml' },
    },
    {
      id: 'lim',
      type: 'limit',
      label: 'Cap 5',
      config: { count: 5 },
    },
    {
      id: 'out',
      type: 'output',
      label: 'Resurrection',
      config: {},
    },
  ],
  edges: [{ from: 'src', to: 'lim' }],
};

describe('ConnectDialog (T075)', () => {
  beforeEach(() => {
    const cloned = structuredClone(testPipe);
    useEditorStore.getState().replaceDocument({
      pipe: cloned,
      layout: autoLayout(cloned),
    });
  });

  it('lists only targets allowed by canConnect, calls addEdge on choice, and restores focus on Esc', () => {
    const triggerBtn = document.createElement('button');
    triggerBtn.setAttribute('data-testid', 'pipe-node-card-lim');
    document.body.appendChild(triggerBtn);
    triggerBtn.focus();

    const onClose = vi.fn();
    render(<ConnectDialog sourceNodeId="lim" open={true} onClose={onClose} />);

    const listbox = screen.getByRole('listbox', { name: /Connect to/i });
    expect(listbox).toBeInTheDocument();

    // From 'lim':
    // - 'src' is a source (takes no input) + upstream (would cycle) -> disallowed
    // - 'lim' is self-loop -> disallowed
    // - 'out' is allowed!
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent(/Resurrection/i);

    // Press Escape -> closes and restores focus to node card
    fireEvent.keyDown(listbox, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(triggerBtn);

    // Choose the option -> adds edge lim -> out
    fireEvent.click(options[0]!);
    expect(useEditorStore.getState().pipe.edges).toContainEqual({
      from: 'lim',
      to: 'out',
    });

    triggerBtn.remove();
  });
});
