import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { OutputRegion } from './OutputRegion';
import { useRunStore } from '../run/store';

describe('OutputRegion', () => {
  beforeEach(() => {
    useRunStore.getState().reset();
  });

  it('shows total count and renders title, link, date, and summary safely as plain text', () => {
    useRunStore.getState().setDone(
      {
        output: [
          {
            title: 'Safe Item',
            link: 'https://example.org/safe',
            published: '2026-11-17T03:00:00Z',
            summary: '<b>Bold summary</b><img src=x onerror="alert(1)">',
          },
          {
            title: 'Evil Link Item',
            link: 'javascript:alert(1)',
            published: '2026-11-17T04:00:00Z',
            summary: 'Plain text summary',
          },
        ],
        nodes: {},
      },
      1,
    );

    const { container } = render(<OutputRegion />);

    expect(screen.getByRole('region', { name: 'Output' })).toBeInTheDocument();
    expect(screen.getByText(/2 items/i)).toBeInTheDocument();
    expect(screen.getByText('Safe Item')).toBeInTheDocument();
    expect(screen.getByText('Bold summary')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();

    const safeAnchor = screen.getByRole('link', { name: 'Safe Item' });
    expect(safeAnchor).toHaveAttribute('href', 'https://example.org/safe');
    expect(safeAnchor).toHaveAttribute('target', '_blank');

    // javascript: link is rendered as plain text, not an <a>
    expect(screen.queryByRole('link', { name: 'Evil Link Item' })).toBeNull();
    expect(screen.getByText('Evil Link Item')).toBeInTheDocument();
  });
});
