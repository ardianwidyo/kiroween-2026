import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { PipeNodeCard, type PipeNodeData } from './PipeNode';

function renderCard(fromCatalog: boolean | undefined) {
  const data: PipeNodeData = {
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
    ...(fromCatalog === undefined ? {} : { fromCatalog }),
  };
  return render(
    <ReactFlowProvider>
      <PipeNodeCard data={data} selected={false} />
    </ReactFlowProvider>,
  );
}

describe('PipeNode catalog tag', () => {
  it('shows visible "from the catalog" text and extends the accessible name', () => {
    renderCard(true);

    expect(screen.getByTestId('catalog-tag-hn')).toHaveTextContent('from the catalog');
    expect(
      screen.getByRole('group', {
        name: 'Hacker News — RSS / Atom feed, alive, 20 items, address chosen by the medium from the catalog',
      }),
    ).toBeInTheDocument();
  });

  it.each([[false], [undefined]])('shows nothing for fromCatalog=%s', (value) => {
    renderCard(value);

    expect(screen.queryByTestId('catalog-tag-hn')).toBeNull();
    expect(screen.getByRole('group').getAttribute('aria-label')).not.toContain('catalog');
  });
});
