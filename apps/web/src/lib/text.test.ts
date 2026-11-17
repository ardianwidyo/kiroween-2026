import { describe, expect, it } from 'vitest';
import { stripTags, truncate } from './text';

describe('text utilities', () => {
  it('strips HTML tags including script without executing code', () => {
    expect(stripTags('<b>x</b><script>alert(1)</script>')).toBe('x');
    expect(stripTags('<img src=x onerror=alert(1)>hello')).toBe('hello');
  });

  it('truncates strings longer than 200 characters and appends ellipsis', () => {
    const short = 'hello world';
    expect(truncate(short)).toBe(short);

    const exact = 'a'.repeat(200);
    expect(truncate(exact)).toBe(exact);

    const long = 'a'.repeat(205);
    expect(truncate(long)).toBe(`${'a'.repeat(200)}…`);
  });
});
