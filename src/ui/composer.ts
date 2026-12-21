import { shorten } from '../../shared/issue-format';
import type { I18n, MessageKey } from '../i18n';
import { h } from './dom';

export interface Composer {
  readonly element: HTMLElement;
  readonly textarea: HTMLTextAreaElement;
  setBusy(busy: boolean): void;
  setError(key: MessageKey | null): void;
  focus(): void;
}

export interface ComposerOptions {
  i18n: I18n;
  quote: string;
  label: MessageKey;
  submitLabel: MessageKey;
  placeholder: MessageKey;
  /** Disable submitting with this error (e.g. selection too long). */
  blockedBy?: MessageKey;
  onSubmit(text: string): void;
  onCancel(): void;
}

/** Comment composer card: textarea, submit, cancel; Esc cancels, Ctrl/Cmd+Enter submits. */
export function createComposer(o: ComposerOptions): Composer {
  const { i18n } = o;
  const textarea = h('textarea', {
    attrs: { placeholder: i18n.t(o.placeholder), 'aria-label': i18n.t(o.label), maxlength: 5000, rows: 3 },
  });
  const error = h('div', { class: 'error', attrs: { role: 'alert', hidden: true } });
  const submit = h('button', {
    class: 'btn primary',
    text: i18n.t(o.submitLabel),
    attrs: { type: 'submit' },
  });
  const cancel = h('button', {
    class: 'btn',
    text: i18n.t('composer.cancel'),
    attrs: { type: 'button' },
    on: { click: () => o.onCancel() },
  });
  let busy = false;
  let failed = false;
  const trySubmit = (): void => {
    const text = textarea.value.trim();
    if (busy || o.blockedBy || text === '') return;
    o.onSubmit(text);
  };
  const form = h(
    'form',
    {
      on: {
        submit: (e) => {
          e.preventDefault();
          trySubmit();
        },
      },
    },
    [
      h('div', { class: 'quote', text: i18n.t('format.quote', { text: shorten(o.quote, 160) }) }),
      textarea,
      error,
      h('div', { class: 'row' }, [
        h('span', { class: 'hint spacer', text: i18n.t('composer.hint') }),
        cancel,
        submit,
      ]),
    ],
  );
  const element = h(
    'div',
    { class: 'card composer', attrs: { role: 'dialog', 'aria-label': i18n.t(o.label) } },
    [form],
  );
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      o.onCancel();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      trySubmit();
    }
  });
  const api: Composer = {
    element,
    textarea,
    setBusy(b) {
      busy = b;
      submit.disabled = b || Boolean(o.blockedBy);
      textarea.readOnly = b;
      submit.textContent = i18n.t(b ? 'composer.sending' : failed ? 'composer.retry' : o.submitLabel);
    },
    setError(key) {
      failed = key !== null;
      error.hidden = key === null;
      error.textContent = key ? i18n.t(key) : '';
      submit.textContent = i18n.t(failed ? 'composer.retry' : o.submitLabel);
    },
    focus: () => textarea.focus(),
  };
  if (o.blockedBy) {
    api.setError(o.blockedBy);
    submit.textContent = i18n.t(o.submitLabel);
    submit.disabled = true;
  }
  return api;
}
