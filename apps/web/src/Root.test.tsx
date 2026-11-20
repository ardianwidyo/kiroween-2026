import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Root } from './Root';

vi.mock('./App', () => ({ App: () => <div data-testid="editor">editor</div> }));
vi.mock('./share/SharePage', () => ({
  SharePage: ({ id }: { id: string }) => <div data-testid="share">{id}</div>,
}));

describe('Root routing', () => {
  it('shows the share page for /p/{id}', () => {
    render(<Root pathname="/p/a2b3c4d5e6f7" />);

    expect(screen.getByTestId('share')).toHaveTextContent('a2b3c4d5e6f7');
    expect(screen.queryByTestId('editor')).not.toBeInTheDocument();
  });

  it.each([
    '/',
    '/p/a2b3c4d5e6f7.json',
    '/p/a2b3c4d5e6f7.rss',
    '/p/NOTVALID123',
    '/p/a2b3c4d5e6f',
    '/p/a2b3c4d5e6f78',
    '/p/a2b3c4d5e6f7/extra',
    '/something/else',
  ])('shows the editor for %s', (pathname) => {
    render(<Root pathname={pathname} />);

    expect(screen.getByTestId('editor')).toBeInTheDocument();
    expect(screen.queryByTestId('share')).not.toBeInTheDocument();
  });
});
