// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { markdownToText, renderMarkdown } from '../../src/ui/markdown';

const html = (md: string): string => {
  const div = document.createElement('div');
  div.append(renderMarkdown(md));
  return div.innerHTML;
};

describe('renderMarkdown', () => {
  it('renders paragraphs, line breaks and inline styles', () => {
    expect(html('a **b** *c* _d_ `e`\nnext\n\npara')).toBe(
      '<p>a <strong>b</strong> <em>c</em> <em>d</em> <code>e</code><br>next</p><p>para</p>',
    );
  });

  it('treats HTML as text', () => {
    expect(html('<img src=x onerror=alert(1)><script>alert(1)</script>')).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    );
  });

  it('renders only http(s) links, with safe rel and target', () => {
    expect(html('[site](https://example.org/a)')).toBe(
      '<p><a href="https://example.org/a" target="_blank" rel="noopener noreferrer nofollow">site</a></p>',
    );
    expect(html('[x](javascript:alert(1))')).not.toContain('<a');
    expect(html('[x](data:text/html,hi)')).not.toContain('<a');
    expect(html('see https://example.org/x')).toContain('<a href="https://example.org/x"');
  });

  it('does not let markup inside link text or code become HTML', () => {
    expect(html('[<b>x</b>](https://example.org)')).toContain('&lt;b&gt;x&lt;/b&gt;</a>');
    expect(html('`<i>`')).toBe('<p><code>&lt;i&gt;</code></p>');
  });

  it('keeps underscores inside words', () => {
    expect(html('snake_case_name')).toBe('<p>snake_case_name</p>');
  });
});

describe('markdownToText', () => {
  it('drops markdown markers and keeps the words', () => {
    expect(markdownToText('Only *standing* gulls, **all** of them, see `count`.')).toBe(
      'Only standing gulls, all of them, see count.',
    );
  });

  it('turns line and paragraph breaks into single spaces', () => {
    expect(markdownToText('one\ntwo\n\nthree')).toBe('one two three');
  });

  it('keeps HTML as text', () => {
    expect(markdownToText('<b>x</b>')).toBe('<b>x</b>');
  });
});
