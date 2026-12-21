import { shorten } from '../../shared/issue-format';
import type { Thread } from '../../shared/types';
import type { I18n } from '../i18n';
import { clear, h } from './dom';
import { trapFocus } from './focus';
import { markdownToText } from './markdown';

export interface PanelEntry {
  thread: Thread;
  anchored: boolean;
}

export interface PanelCallbacks {
  onClose(): void;
  onShowResolved(show: boolean): void;
  onJump(id: number, trigger: HTMLElement): void;
  onReanchor(id: number): void;
  onCancelReanchor(): void;
  onResolve(id: number): void;
}

export interface Panel {
  readonly element: HTMLElement;
  render(entries: PanelEntry[], state: { showResolved: boolean; reanchorId: number | null }): void;
  focus(): void;
}

/** Side panel: threads of the page, "show resolved" switch, and the orphaned list. */
export function createPanel(i18n: I18n, cb: PanelCallbacks): Panel {
  const titleId = 'jn-panel-title';
  const close = h('button', {
    class: 'btn',
    text: '×',
    attrs: { type: 'button', 'aria-label': i18n.t('panel.close') },
    on: { click: () => cb.onClose() },
  });
  const resolvedBox = h('input', { attrs: { type: 'checkbox' } });
  resolvedBox.addEventListener('change', () => cb.onShowResolved(resolvedBox.checked));
  const content = h('div', { class: 'content' });
  const element = h(
    'aside',
    { class: 'panel', attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': titleId } },
    [
      h('header', {}, [h('h2', { text: i18n.t('panel.title'), attrs: { id: titleId } }), close]),
      h('div', { class: 'content' }, [
        h('label', { class: 'switch' }, [resolvedBox, i18n.t('panel.showResolved')]),
        content,
      ]),
    ],
  );
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cb.onClose();
    }
  });
  trapFocus(element);

  const meta = (t: Thread): string => {
    const parts = [t.author.name, i18n.time(t.createdAt)];
    if (t.replyCount > 0) parts.push(i18n.plural('thread.replies', t.replyCount));
    return parts.join(' · ');
  };

  return {
    element,
    focus: () => close.focus(),
    render(entries, state) {
      resolvedBox.checked = state.showResolved;
      clear(content);
      if (state.reanchorId !== null) {
        content.append(
          h('div', { class: 'notice', attrs: { role: 'status' } }, [
            i18n.t('panel.reanchorHint'),
            h('div', { class: 'row' }, [
              h('button', {
                class: 'btn',
                text: i18n.t('panel.reanchorCancel'),
                attrs: { type: 'button' },
                on: { click: () => cb.onCancelReanchor() },
              }),
            ]),
          ]),
        );
      }
      const visible = (t: Thread): boolean => t.state === 'open' || state.showResolved;
      const anchored = entries.filter((e) => e.anchored && visible(e.thread));
      const orphaned = entries.filter((e) => !e.anchored && visible(e.thread));
      if (anchored.length === 0 && orphaned.length === 0) {
        content.append(h('p', { class: 'hint', text: i18n.t('panel.empty') }));
      }
      const list = h('ul');
      anchored.forEach((e, i) => {
        const t = e.thread;
        const item = h(
          'button',
          {
            class: 'item',
            attrs: { type: 'button', 'data-thread': t.id, 'data-state': t.state },
          },
          [
            h('span', { class: 'meta' }, [
              h('strong', { text: `${i + 1}. ${shorten(markdownToText(t.body), 80)}` }),
              t.state === 'resolved' ? h('span', { class: 'tag', text: i18n.t('thread.resolved') }) : null,
            ]),
            h('span', {
              class: 'excerpt',
              text: t.anchor ? i18n.t('format.quote', { text: shorten(t.anchor.exact, 80) }) : '',
            }),
            h('span', { class: 'meta', text: meta(t) }),
          ],
        );
        item.addEventListener('click', () => cb.onJump(t.id, item));
        list.append(h('li', {}, [item]));
      });
      content.append(list);
      if (orphaned.length > 0) {
        content.append(
          h('h3', { text: i18n.t('panel.orphaned') }),
          h('p', { class: 'hint', text: i18n.t('panel.orphanedHint') }),
        );
        const ol = h('ul', { class: 'orphans' });
        for (const { thread: t } of orphaned) {
          const auto = t.state === 'resolved' && t.resolvedReason === 'orphaned';
          ol.append(
            h('li', { class: 'orphan', attrs: { 'data-thread': t.id, 'data-state': t.state } }, [
              h('div', { class: 'meta' }, [
                h('strong', { text: shorten(markdownToText(t.body), 80) }),
                auto ? h('span', { class: 'tag', text: i18n.t('panel.autoclosed') }) : null,
                t.state === 'resolved' && !auto
                  ? h('span', { class: 'tag', text: i18n.t('thread.resolved') })
                  : null,
              ]),
              t.anchor
                ? h('div', { class: 'quote', attrs: { title: i18n.t('panel.lastQuote') } }, [
                    i18n.t('format.quote', { text: shorten(t.anchor.exact, 160) }),
                  ])
                : null,
              h('div', { class: 'meta', text: meta(t) }),
              h('div', { class: 'row' }, [
                h('button', {
                  class: 'btn',
                  text: i18n.t('panel.reanchor'),
                  attrs: { type: 'button', 'aria-pressed': state.reanchorId === t.id ? 'true' : 'false' },
                  on: { click: () => cb.onReanchor(t.id) },
                }),
                t.state === 'open'
                  ? h('button', {
                      class: 'btn',
                      text: i18n.t('thread.resolve'),
                      attrs: { type: 'button' },
                      on: { click: () => cb.onResolve(t.id) },
                    })
                  : null,
              ]),
            ]),
          );
        }
        content.append(ol);
      }
    },
  };
}
