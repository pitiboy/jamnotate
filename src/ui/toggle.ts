import type { Position } from '../../shared/config-core';
import type { I18n } from '../i18n';
import { h } from './dom';
import { commentIcon } from './icons';

export interface Toggle {
  readonly element: HTMLElement;
  readonly button: HTMLButtonElement;
  /** Opens the side panel; only shown in comment mode. */
  readonly panelButton: HTMLButtonElement;
  setOn(on: boolean): void;
  setCount(openThreads: number): void;
}

/** Floating comment-mode toggle: keyboard accessible, `aria-pressed`, open-thread badge. */
export function createToggle(
  i18n: I18n,
  position: Position,
  onToggle: () => void,
  onPanel: () => void = () => {},
): Toggle {
  const badge = h('span', { class: 'badge', attrs: { 'aria-hidden': 'true', hidden: true } });
  const button = h(
    'button',
    {
      class: 'fab toggle',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: { click: () => onToggle() },
    },
    [commentIcon(), badge],
  );
  const panelButton = h('button', {
    class: 'fab panel-button',
    text: i18n.t('app.name'),
    attrs: { type: 'button', 'aria-label': i18n.t('panel.open'), 'aria-expanded': 'false', hidden: true },
    on: { click: () => onPanel() },
  });
  const element = h('div', { class: 'dock', attrs: { 'data-position': position } }, [panelButton, button]);
  let on = false;
  let count = 0;
  const label = (): void => {
    const countText = count > 0 ? `, ${i18n.plural('toggle.count', count)}` : '';
    button.setAttribute('aria-label', `${i18n.t('toggle.label')}${countText}`);
    button.title = i18n.t(on ? 'toggle.turnOff' : 'toggle.turnOn');
    button.setAttribute('aria-pressed', String(on));
  };
  label();
  return {
    element,
    button,
    panelButton,
    setOn(v) {
      on = v;
      panelButton.hidden = !v;
      label();
    },
    setCount(n) {
      count = n;
      badge.textContent = String(n);
      badge.hidden = n === 0;
      label();
    },
  };
}
