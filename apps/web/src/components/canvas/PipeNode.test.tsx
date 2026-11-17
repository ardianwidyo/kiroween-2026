import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { PipeNodeCard, type PipeNodeData } from './PipeNode';

function renderCard(data: Partial<PipeNodeData> = {}) {
  const fullData: PipeNodeData = {
    nodeId: 'hn',
    nodeType: 'source.feed',
    label: 'Hacker News',
    displayStatus: 'alive',
    badge: '✓ 20',
    effect: 'ectoplasm',
    count: 20,
    truncated: false,
    stale: false,
    materialize: false,
    ...data,
  };
  return render(
    <ReactFlowProvider>
      <PipeNodeCard data={fullData} selected={false} />
    </ReactFlowProvider>,
  );
}

describe('PipeNode', () => {
  it('computes accessible name "{label or id} — {type title}, {display status}, {count} items"', () => {
    renderCard();
    expect(
      screen.getByRole('group', {
        name: 'Hacker News — RSS / Atom feed, alive, 20 items',
      }),
    ).toBeInTheDocument();
  });

  it('shows the text badge for every display status', () => {
    const statuses: {
      status: PipeNodeData['displayStatus'];
      badge: string;
    }[] = [
      { status: 'alive', badge: '✓ 20' },
      { status: 'starved', badge: 'No input — Hacker News is cursed' },
      { status: 'partial', badge: '✓ 5 · 1 cursed upstream' },
      { status: 'cursed', badge: 'Cursed' },
      { status: 'adrift', badge: 'Not part of the run' },
      { status: 'unknown', badge: 'Not run yet' },
      { status: 'invalid', badge: 'Needs attention' },
    ];

    for (const s of statuses) {
      const { unmount } = renderCard({
        displayStatus: s.status,
        badge: s.badge,
      });
      expect(screen.getByText(s.badge)).toBeInTheDocument();
      unmount();
    }
  });

  it('renders no input handle on sources and no output handle on output node', () => {
    const { container: srcContainer, unmount: u1 } = renderCard({
      nodeType: 'source.feed',
    });
    expect(srcContainer.querySelector('[data-handlepos="left"]')).toBeNull();
    expect(srcContainer.querySelector('[data-handlepos="right"]')).not.toBeNull();
    u1();

    const { container: outContainer, unmount: u2 } = renderCard({
      nodeType: 'output',
    });
    expect(outContainer.querySelector('[data-handlepos="left"]')).not.toBeNull();
    expect(outContainer.querySelector('[data-handlepos="right"]')).toBeNull();
    u2();
  });

  it('keeps fixed card dimensions and clips a 2,000-character label', () => {
    const hugeLabel = 'W'.repeat(2000);
    renderCard({ label: hugeLabel });
    const card = screen.getByTestId('pipe-node-card-hn');
    expect(card.className).toContain('w-[220px]');
    expect(card.className).toContain('h-[96px]');
    expect(card.className).toContain('overflow-hidden');
  });

  it('applies the .materialize class when materialize=true (origin: "seance", T083)', () => {
    renderCard({ materialize: true });
    const card = screen.getByTestId('pipe-node-card-hn');
    expect(card.className).toContain('materialize');
  });
});
