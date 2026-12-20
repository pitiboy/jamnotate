// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { buildTextIndex, createAnchor, locate, resolveAnchor } from '../../src/anchoring';

function setBody(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body;
}

/** Range over the first occurrence of `needle` inside element `el` (single text node). */
function rangeIn(el: Element, needle: string, occurrence = 0): Range {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    let i = t.data.indexOf(needle);
    while (i >= 0) {
      if (seen === occurrence) {
        const r = document.createRange();
        r.setStart(t, i);
        r.setEnd(t, i + needle.length);
        return r;
      }
      seen++;
      i = t.data.indexOf(needle, i + 1);
    }
  }
  throw new Error(`not found: ${needle}`);
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('text index', () => {
  it('normalises whitespace and separates blocks', () => {
    const body = setBody('<p>  One\n   two  </p><p>three</p>');
    expect(buildTextIndex(body).text).toBe('One two three');
  });

  it('ignores script, style, hidden nodes and jamnotate UI', () => {
    const body = setBody(
      '<p>keep</p><script>var x=1</script><style>p{}</style><p hidden>hide</p>' +
        '<p style="display:none">none</p><div data-jamnotate-root>ui</div><p>also</p>',
    );
    expect(buildTextIndex(body).text).toBe('keep also');
  });

  it('joins inline elements without extra spaces', () => {
    const body = setBody('<p>pa<b>rt</b>ial <i>word</i></p>');
    expect(buildTextIndex(body).text).toBe('partial word');
  });
});

describe('createAnchor', () => {
  it('creates exact, prefix and suffix', () => {
    const body = setBody(
      '<h2 id="sec">Section</h2><p>Every morning the ferry leaves the quiet harbour at seven sharp.</p>',
    );
    const a = createAnchor(rangeIn(body, 'the quiet harbour'), body);
    expect(a?.exact).toBe('the quiet harbour');
    expect(a?.prefix).toBe(' Every morning the ferry leaves ');
    expect(a?.suffix).toBe(' at seven sharp.');
    expect(a?.headingId).toBe('sec');
  });

  it('handles selections across inline elements', () => {
    const body = setBody('<p>A <b>bold</b> and <i>italic</i> phrase.</p>');
    const r = document.createRange();
    r.setStart(body.querySelector('b')!.firstChild!, 1);
    r.setEnd(body.querySelector('i')!.firstChild!, 3);
    expect(createAnchor(r, body)?.exact).toBe('old and ita');
  });

  it('handles element boundaries and trims whitespace', () => {
    const body = setBody('<p>first</p><p>  second  </p>');
    const r = document.createRange();
    r.selectNodeContents(body.querySelectorAll('p')[1]!);
    expect(createAnchor(r, body)?.exact).toBe('second');
  });

  it('returns null for whitespace-only selections', () => {
    const body = setBody('<p>a   b</p>');
    const t = body.querySelector('p')!.firstChild!;
    const r = document.createRange();
    r.setStart(t, 1);
    r.setEnd(t, 4);
    expect(createAnchor(r, body)).toBeNull();
  });
});

describe('resolveAnchor', () => {
  const page =
    '<p>The captain counts the gulls on the pier and writes the number in a small blue notebook.</p>' +
    '<p>On Saturdays the market fills the square with crates of pears and coils of rope.</p>';

  it('finds an exact unique match and maps it back to the DOM', () => {
    const body = setBody(page);
    const anchor = createAnchor(rangeIn(body, 'small blue notebook'), body)!;
    const res = resolveAnchor(anchor, body);
    expect(res.status).toBe('anchored');
    if (res.status === 'anchored') {
      expect(res.method).toBe('exact');
      expect(res.range.toString()).toBe('small blue notebook');
    }
  });

  it('finds moved text', () => {
    const body = setBody(page);
    const anchor = createAnchor(rangeIn(body, 'crates of pears'), body)!;
    setBody(
      '<section><h3>New intro</h3><p>Moved: on Saturdays the market fills the square with crates of pears and coils of rope.</p></section>',
    );
    const res = resolveAnchor(anchor, document.body);
    expect(res.status).toBe('anchored');
    if (res.status === 'anchored') expect(res.range.toString()).toBe('crates of pears');
  });

  it('disambiguates duplicated phrases by context', () => {
    const body = setBody(
      '<p>The bell rings twice at noon.</p><p>Later the bell rings twice at noon, then silence.</p>',
    );
    const anchor = createAnchor(rangeIn(body, 'the bell rings twice', 0), body)!;
    const second = createAnchor(rangeIn(body, 'bell rings twice at noon', 1), body)!;
    const r2 = resolveAnchor(second, body);
    expect(r2.status === 'anchored' && r2.method).toBe('context');
    if (r2.status === 'anchored') expect(r2.start).toBeGreaterThan(30);
    const r1 = resolveAnchor(anchor, body);
    expect(r1.status === 'anchored' && r1.start).toBe(buildTextIndex(body).text.indexOf('the bell rings'));
  });

  it('re-anchors after edited words (fuzzy)', () => {
    const body = setBody(page);
    const anchor = createAnchor(rangeIn(body, 'counts the gulls on the pier and writes the number'), body)!;
    setBody(page.replace('counts the gulls on the pier', 'counts the seagulls on the old pier'));
    const res = resolveAnchor(anchor, document.body);
    expect(res.status).toBe('anchored');
    if (res.status === 'anchored') {
      expect(res.method).toBe('fuzzy');
      expect(res.range.toString()).toBe('counts the seagulls on the old pier and writes the number');
    }
  });

  it('re-anchors a short edited phrase', () => {
    const body = setBody(page);
    const anchor = createAnchor(rangeIn(body, 'small blue notebook'), body)!;
    setBody(page.replace('small blue notebook', 'small grey notebook'));
    const res = resolveAnchor(anchor, document.body);
    expect(res.status === 'anchored' && res.range.toString()).toBe('small grey notebook');
  });

  it('orphans deleted text', () => {
    const body = setBody(page);
    const anchor = createAnchor(rangeIn(body, 'writes the number in a small blue notebook'), body)!;
    setBody('<p>On Saturdays the market fills the square with crates of pears and coils of rope.</p>');
    expect(resolveAnchor(anchor, document.body)).toEqual({ status: 'orphaned' });
  });

  it('orphans an empty anchor', () => {
    const body = setBody(page);
    expect(locate(buildTextIndex(body), { exact: '', prefix: '', suffix: '' })).toBeNull();
  });

  it('works when the text appears several times without context', () => {
    const body = setBody('<p>echo echo echo</p>');
    const res = resolveAnchor({ exact: 'echo', prefix: '', suffix: '' }, body);
    expect(res.status === 'anchored' && res.start).toBe(0);
  });
});
