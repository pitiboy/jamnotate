/**
 * Limited, safe markdown for comments: paragraphs, line breaks, **bold**, *italic* / _italic_, `code`,
 * [text](https://…) links and bare https URLs. Output is built from DOM nodes; HTML in the input is text.
 */
const INLINE =
  /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]{1,200}\]\(https?:\/\/[^\s)]{1,500}\)|(?<![\w*])\*[^*\n]+\*(?!\w)|(?<!\w)_[^_\n]+_(?!\w)|https?:\/\/[^\s<>()]{1,500})/g;

function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

function link(text: string, href: string): Node {
  const safe = safeHref(href);
  if (!safe) return document.createTextNode(text);
  const a = document.createElement('a');
  a.href = safe;
  a.textContent = text;
  a.target = '_blank';
  a.rel = 'noopener noreferrer nofollow';
  return a;
}

function inline(text: string, out: Node[]): void {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const tok = m[0];
    const i = m.index ?? 0;
    if (i > last) out.push(document.createTextNode(text.slice(last, i)));
    last = i + tok.length;
    if (tok.startsWith('**')) {
      const b = document.createElement('strong');
      b.textContent = tok.slice(2, -2);
      out.push(b);
    } else if (tok.startsWith('`')) {
      const c = document.createElement('code');
      c.textContent = tok.slice(1, -1);
      out.push(c);
    } else if (tok.startsWith('[')) {
      const mm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok);
      out.push(mm ? link(mm[1] ?? '', mm[2] ?? '') : document.createTextNode(tok));
    } else if (tok.startsWith('*') || tok.startsWith('_')) {
      const em = document.createElement('em');
      em.textContent = tok.slice(1, -1);
      out.push(em);
    } else {
      out.push(link(tok, tok));
    }
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
}

export function renderMarkdown(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (const para of text.trim().split(/\n{2,}/)) {
    const p = document.createElement('p');
    para.split('\n').forEach((line, i) => {
      if (i > 0) p.append(document.createElement('br'));
      const nodes: Node[] = [];
      inline(line, nodes);
      p.append(...nodes);
    });
    frag.append(p);
  }
  return frag;
}

/** The comment as plain text, without markdown markers (for one-line previews such as the panel list). */
export function markdownToText(text: string): string {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) parts.push((node as Text).data);
    else if (node.nodeName === 'BR' || node.nodeName === 'P') parts.push(' ');
    node.childNodes.forEach(walk);
  };
  walk(renderMarkdown(text));
  return parts.join('').replace(/\s+/g, ' ').trim();
}
