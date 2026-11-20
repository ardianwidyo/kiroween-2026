import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TombstoneCard } from './TombstoneCard';

const props = {
  nodeId: 'hn',
  nodeType: 'source.feed',
  label: 'Hacker News',
  typeTitle: 'RSS / Atom feed',
  message: "Source 'Hacker News' returned 404 Not Found",
  code: 'http_status',
} as const;

describe('TombstoneCard readOnly', () => {
  it('has no Exorcise button and says the page is read-only', () => {
    render(<TombstoneCard {...props} readOnly />);

    expect(screen.queryByRole('button', { name: 'Exorcise' })).not.toBeInTheDocument();
    expect(
      screen.getByText('This page is read-only. Open a copy in the editor to fix it.'),
    ).toBeInTheDocument();
    expect(screen.getByText("Source 'Hacker News' returned 404 Not Found")).toBeInTheDocument();
  });

  it('keeps the Exorcise button in the editor', () => {
    render(<TombstoneCard {...props} />);

    expect(screen.getByRole('button', { name: 'Exorcise' })).toBeInTheDocument();
  });
});
