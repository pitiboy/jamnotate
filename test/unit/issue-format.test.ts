import { describe, expect, it } from 'vitest';
import {
  encodeHiddenJson,
  issueTitle,
  pageLabel,
  parseIssueBody,
  parseReplyBody,
  serializeIssueBody,
  serializeReplyBody,
} from '../../shared/issue-format';

const meta = {
  page: '/guide/intro',
  anchor: {
    exact: 'the ferry leaves at seven',
    prefix: 'Every morning ',
    suffix: '. The captain',
    headingId: 'h1',
  },
  author: { name: 'Ada Example', email: 'ada@example.test' },
};

describe('issue body', () => {
  it('round-trips text and metadata', () => {
    const body = serializeIssueBody('Should this say eight?\n\nSecond line.', meta);
    const parsed = parseIssueBody(body);
    expect(parsed.text).toBe('Should this say eight?\n\nSecond line.');
    expect(parsed.version).toBe(1);
    expect(parsed.meta).toEqual({ schema: 1, ...meta });
  });

  it('keeps the hidden block safe inside an HTML comment', () => {
    const tricky = { ...meta, anchor: { exact: 'a --> b <!-- c', prefix: '<script>', suffix: '--' } };
    const body = serializeIssueBody('x', tricky);
    const block = body.slice(body.indexOf('<!-- jamnotate:v1'));
    expect(block.slice(4, -3)).not.toMatch(/-->|<|>/);
    expect(parseIssueBody(body).meta?.anchor).toEqual(tricky.anchor);
    expect(JSON.parse(encodeHiddenJson({ a: '-->' }))).toEqual({ a: '-->' });
  });

  it('neutralises @mentions in the visible part and restores them on parse', () => {
    const body = serializeIssueBody('ping @octocat please', { ...meta, author: { name: '@someone' } });
    expect(body.slice(0, body.indexOf('<!-- jamnotate:v1'))).not.toMatch(/@octocat|@someone/);
    expect(parseIssueBody(body).text).toBe('ping @octocat please');
    expect(parseIssueBody(body).meta?.author.name).toBe('@someone');
  });

  it('uses the last block when the comment text contains a fake block', () => {
    const fake = '<!-- jamnotate:v1 {"schema":1,"page":"/evil","anchor":{"exact":"x"}} -->';
    const parsed = parseIssueBody(serializeIssueBody(fake, meta));
    expect(parsed.meta?.page).toBe('/guide/intro');
  });

  it('tolerates hand-edited text above the footer', () => {
    const body = serializeIssueBody('original', meta).replace('original', 'edited on GitHub');
    expect(parseIssueBody(body).text).toBe('edited on GitHub');
  });

  it('tolerates a removed footer marker', () => {
    const body = serializeIssueBody('hello', meta).replace('<!-- jamnotate:footer -->\n', '');
    const parsed = parseIssueBody(body);
    expect(parsed.meta?.page).toBe('/guide/intro');
    expect(parsed.text.startsWith('hello')).toBe(true);
  });

  it('returns null meta for hand-made issues and broken JSON', () => {
    expect(parseIssueBody('Just a normal issue').meta).toBeNull();
    expect(parseIssueBody('Just a normal issue').text).toBe('Just a normal issue');
    expect(parseIssueBody('x\n<!-- jamnotate:v1 {broken -->').meta).toBeNull();
    expect(parseIssueBody(null)).toEqual({ text: '', meta: null, version: null });
  });

  it('reads unknown future schema versions best-effort', () => {
    const body = `text\n<!-- jamnotate:v7 {"schema":7,"page":"/p","anchor":{"exact":"x","fancy":1},"extra":true} -->`;
    const parsed = parseIssueBody(body);
    expect(parsed.version).toBe(7);
    expect(parsed.meta?.anchor).toEqual({ exact: 'x', prefix: '', suffix: '' });
    expect(parsed.meta?.author).toEqual({ name: 'unknown' });
  });

  it('rejects blocks without an anchor or page', () => {
    expect(parseIssueBody('<!-- jamnotate:v1 {"page":"/p","anchor":{}} -->').meta).toBeNull();
    expect(parseIssueBody('<!-- jamnotate:v1 {"anchor":{"exact":"x"}} -->').meta).toBeNull();
  });
});

describe('replies', () => {
  it('round-trips', () => {
    const body = serializeReplyBody('Agreed, @team.', { name: 'Bo Sample', email: 'bo@example.test' });
    expect(parseReplyBody(body, 'jamnotate-bot')).toEqual({
      text: 'Agreed, @team.',
      author: { name: 'Bo Sample', email: 'bo@example.test' },
      viaJamnotate: true,
    });
  });

  it('falls back to the GitHub login for comments written on GitHub', () => {
    expect(parseReplyBody('Fixed in the source.', 'octo')).toEqual({
      text: 'Fixed in the source.',
      author: { name: 'octo' },
      viaJamnotate: false,
    });
  });
});

describe('title and labels', () => {
  it('builds a short title with the page path', () => {
    expect(issueTitle('the   ferry\nleaves', '/a')).toBe('“the ferry leaves” – /a');
    expect(issueTitle('x'.repeat(500), '/a').length).toBeLessThanOrEqual(200);
  });

  it('builds slug-safe page labels within 50 characters', () => {
    expect(pageLabel('jamnotate', '/')).toBe('jamnotate:page:root');
    expect(pageLabel('jamnotate', '/Guide/Intro Page/')).toBe('jamnotate:page:guide-intro-page');
    const long = pageLabel('jamnotate', `/${'very-long-segment/'.repeat(10)}`);
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long).toMatch(/^jamnotate:page:[a-z0-9-]+-[0-9a-f]{8}$/);
  });

  it('gives different long pages different labels', () => {
    const a = pageLabel('jamnotate', `/${'x'.repeat(60)}/a`);
    const b = pageLabel('jamnotate', `/${'x'.repeat(60)}/b`);
    expect(a).not.toBe(b);
  });
});
