import { describe, expect, it } from 'vitest';
import { safeUrl } from './safeUrl';

describe('safeUrl', () => {
  it('accepts only http: and https: URLs', () => {
    expect(safeUrl('https://hnrss.org/frontpage')).toBe('https://hnrss.org/frontpage');
    expect(safeUrl('http://example.com/item')).toBe('http://example.com/item');
  });

  it('rejects javascript:, data:, file:, and relative URLs', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeUrl('file:///etc/passwd')).toBeNull();
    expect(safeUrl('/relative/path')).toBeNull();
    expect(safeUrl('')).toBeNull();
  });
});
