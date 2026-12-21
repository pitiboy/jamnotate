import { shorten } from '../../shared/issue-format';
import type { Reply, Thread } from '../../shared/types';
import type { I18n, MessageKey } from '../i18n';
import { clear, h } from './dom';
import { trapFocus } from './focus';
import { renderMarkdown } from './markdown';

export interface ThreadPopover {
  readonly element: HTMLElement;
  update(thread: Thread): void;
  setReplies(replies: Reply[]): void;
  addReply(reply: Reply): void;
  setError(key: MessageKey | null): void;
  setBusy(busy: boolean): void;
  focus(): void;
}

export interface PopoverOptions {
  i18n: I18n;
  thread: Thread;
  onReply(text: string): void;
  onResolve(): void;
  onReopen(): void;
  onClose(): void;
}

let seq = 0;

/** Thread popover: comment, replies, reply box, resolve/reopen. Focus-trapped, Esc closes. */
export function createThreadPopover(o: PopoverOptions): ThreadPopover {
  const { i18n } = o;
  let thread = o.thread;
  const titleId = `jn-thread-${++seq}`;
  const message = (author: string, createdAt: string, body: string): HTMLElement =>
    h('div', { class: 'msg' }, [
      h('div', { class: 'meta' }, [h('strong', { text: author }), ` · ${i18n.time(createdAt)}`]),
      h('div', { class: 'body' }, [renderMarkdown(body)]),
    ]);
  const quote = h('div', { class: 'quote' });
  const head = h('div');
  const replies = h('div', { attrs: { 'aria-live': 'polite' } }, [
    h('div', { class: 'hint', text: i18n.t('thread.loading') }),
  ]);
  const textarea = h('textarea', {
    attrs: {
      placeholder: i18n.t('thread.replyPlaceholder'),
      'aria-label': i18n.t('thread.reply'),
      maxlength: 5000,
      rows: 2,
    },
  });
  const error = h('div', { class: 'error', attrs: { role: 'alert', hidden: true } });
  const replyBtn = h('button', {
    class: 'btn primary',
    text: i18n.t('thread.reply'),
    attrs: { type: 'submit' },
  });
  const stateBtn = h('button', { class: 'btn', attrs: { type: 'button' } });
  const closeBtn = h('button', {
    class: 'btn',
    text: i18n.t('thread.close'),
    attrs: { type: 'button' },
    on: { click: () => o.onClose() },
  });
  stateBtn.addEventListener('click', () => (thread.state === 'open' ? o.onResolve() : o.onReopen()));
  const submit = (): void => {
    const text = textarea.value.trim();
    if (text && !replyBtn.disabled) o.onReply(text);
  };
  const form = h(
    'form',
    {
      on: {
        submit: (e) => {
          e.preventDefault();
          submit();
        },
      },
    },
    [
      textarea,
      error,
      h('div', { class: 'row' }, [stateBtn, h('span', { class: 'spacer' }), closeBtn, replyBtn]),
    ],
  );
  const title = h('h2', { attrs: { id: titleId } });
  const element = h(
    'div',
    { class: 'card thread', attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId } },
    [title, quote, head, replies, form],
  );
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      o.onClose();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target === textarea) {
      e.preventDefault();
      submit();
    }
  });
  trapFocus(element);

  const api: ThreadPopover = {
    element,
    update(t) {
      thread = t;
      title.textContent =
        t.state === 'resolved'
          ? `${i18n.t('thread.label')} · ${i18n.t('thread.resolved')}`
          : i18n.t('thread.label');
      quote.textContent = t.anchor ? i18n.t('format.quote', { text: shorten(t.anchor.exact, 200) }) : '';
      quote.hidden = !t.anchor;
      clear(head);
      head.append(message(t.author.name, t.createdAt, t.body));
      stateBtn.textContent = i18n.t(t.state === 'open' ? 'thread.resolve' : 'thread.reopen');
    },
    setReplies(list) {
      clear(replies);
      for (const r of list) replies.append(message(r.author.name, r.createdAt, r.body));
    },
    addReply(r) {
      replies.querySelector('.hint')?.remove();
      replies.append(message(r.author.name, r.createdAt, r.body));
      textarea.value = '';
    },
    setError(key) {
      error.hidden = key === null;
      error.textContent = key ? i18n.t(key) : '';
    },
    setBusy(busy) {
      replyBtn.disabled = busy;
      stateBtn.disabled = busy;
      textarea.readOnly = busy;
    },
    focus: () => textarea.focus(),
  };
  api.update(thread);
  return api;
}
