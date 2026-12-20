/** Styles for the shadow root. Themed with CSS custom properties; hosts may override `--jamnotate-*`. */
export const SHADOW_CSS = `
:host {
  all: initial;
  --jn-accent: var(--jamnotate-accent, #6d28d9);
  --jn-accent-fg: var(--jamnotate-accent-fg, #ffffff);
  --jn-bg: var(--jamnotate-bg, #ffffff);
  --jn-fg: var(--jamnotate-fg, #1f2328);
  --jn-muted: var(--jamnotate-muted, #59636e);
  --jn-border: var(--jamnotate-border, #d1d9e0);
  --jn-danger: var(--jamnotate-danger, #b42318);
  --jn-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
  --jn-radius: 10px;
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--jn-fg);
}
:host([data-theme="dark"]) {
  --jn-accent: var(--jamnotate-accent, #a78bfa);
  --jn-accent-fg: var(--jamnotate-accent-fg, #1b1029);
  --jn-bg: var(--jamnotate-bg, #1f2328);
  --jn-fg: var(--jamnotate-fg, #f0f3f6);
  --jn-muted: var(--jamnotate-muted, #b0b8c1);
  --jn-border: var(--jamnotate-border, #3d444d);
  --jn-danger: var(--jamnotate-danger, #ff8182);
}
@media print { :host { display: none !important; } }
/* Host-page rules can still reach the host element (e.g. \`* { font-family: … !important }\`), and inherited
   properties would flow into the shadow tree. Reset them on every top-level container. */
.dock, .layer, .panel {
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-style: normal; font-weight: 400;
  color: var(--jn-fg); letter-spacing: normal; word-spacing: normal; text-transform: none; text-align: left;
  text-indent: 0; text-shadow: none; white-space: normal; visibility: visible; direction: ltr; cursor: auto;
}
*, *::before, *::after { box-sizing: border-box; }
button, textarea, input { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 3px solid var(--jn-accent); outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

.dock { position: fixed; display: flex; gap: 8px; align-items: center; z-index: 3; }
.dock[data-position="bottom-right"] { right: 16px; bottom: 16px; }
.dock[data-position="bottom-left"] { left: 16px; bottom: 16px; }
.dock[data-position="top-right"] { right: 16px; top: 16px; }
.dock[data-position="top-left"] { left: 16px; top: 16px; }
.fab {
  display: inline-flex; align-items: center; gap: 6px; height: 40px; min-width: 40px; padding: 0 12px;
  border-radius: 20px; border: 1px solid var(--jn-border); background: var(--jn-bg); color: var(--jn-fg);
  box-shadow: var(--jn-shadow); opacity: 0.85;
}
.fab:hover, .fab:focus-visible { opacity: 1; }
.fab[aria-pressed="true"] { background: var(--jn-accent); color: var(--jn-accent-fg); border-color: var(--jn-accent); opacity: 1; }
.fab svg { width: 18px; height: 18px; flex: none; }
.badge { min-width: 20px; padding: 0 6px; border-radius: 10px; background: var(--jn-fg); color: var(--jn-bg); font-size: 12px; font-weight: 600; text-align: center; }
.fab[aria-pressed="true"] .badge { background: var(--jn-accent-fg); color: var(--jn-accent); }
.badge[hidden] { display: none; }

.layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 1; }
.pin {
  position: absolute; width: 24px; height: 24px; margin: -12px 0 0 2px; padding: 0; border-radius: 12px 12px 12px 2px;
  border: 2px solid var(--jn-bg); background: var(--jn-accent); color: var(--jn-accent-fg);
  font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,.25);
}
.pin[data-state="resolved"] { opacity: 0.45; }
.pin[data-pending] { opacity: 0.6; }
.pin[aria-expanded="true"] { outline: 3px solid var(--jn-accent); outline-offset: 1px; }

.bubble {
  position: absolute; z-index: 4; padding: 6px 12px; border-radius: 16px; border: 0;
  background: var(--jn-accent); color: var(--jn-accent-fg); box-shadow: var(--jn-shadow); font-weight: 600;
}
.card {
  position: absolute; z-index: 5; width: min(360px, calc(100vw - 24px)); max-height: min(70vh, 560px); overflow: auto;
  background: var(--jn-bg); color: var(--jn-fg); border: 1px solid var(--jn-border); border-radius: var(--jn-radius);
  box-shadow: var(--jn-shadow); padding: 12px;
}
.card h2 { font-size: 13px; margin: 0 0 8px; color: var(--jn-muted); font-weight: 600; }
.quote { margin: 0 0 10px; padding: 4px 8px; border-left: 3px solid var(--jn-accent); color: var(--jn-muted); font-style: italic; overflow-wrap: anywhere; }
textarea {
  display: block; width: 100%; min-height: 72px; resize: vertical; padding: 8px; border-radius: 8px;
  border: 1px solid var(--jn-border); background: var(--jn-bg);
}
.row { display: flex; gap: 8px; align-items: center; justify-content: flex-end; margin-top: 8px; flex-wrap: wrap; }
.row .spacer { flex: 1; }
.btn { padding: 6px 12px; border-radius: 8px; border: 1px solid var(--jn-border); background: var(--jn-bg); }
.btn.primary { background: var(--jn-accent); color: var(--jn-accent-fg); border-color: var(--jn-accent); }
.btn:disabled { opacity: .6; cursor: default; }
.hint { font-size: 12px; color: var(--jn-muted); }
.error { color: var(--jn-danger); font-size: 13px; margin-top: 6px; }
.msg { padding: 8px 0; border-top: 1px solid var(--jn-border); }
.msg:first-of-type { border-top: 0; }
.meta { font-size: 12px; color: var(--jn-muted); margin-bottom: 2px; }
.meta strong { color: var(--jn-fg); }
.body p { margin: 0 0 6px; overflow-wrap: anywhere; }
.body code { font-family: ui-monospace, monospace; font-size: 12px; background: rgba(127,127,127,.15); padding: 0 3px; border-radius: 4px; }
.body a { color: var(--jn-accent); }
.tag { display: inline-block; font-size: 11px; padding: 0 6px; border-radius: 8px; background: rgba(127,127,127,.18); color: var(--jn-muted); margin-left: 6px; }

.panel {
  position: fixed; top: 0; bottom: 0; right: 0; z-index: 6; width: min(340px, 100vw); display: flex; flex-direction: column;
  background: var(--jn-bg); color: var(--jn-fg); border-left: 1px solid var(--jn-border); box-shadow: var(--jn-shadow);
}
.panel header { display: flex; align-items: center; gap: 8px; padding: 12px; border-bottom: 1px solid var(--jn-border); }
.panel header h2 { flex: 1; margin: 0; font-size: 15px; }
.panel .content { flex: 1; overflow: auto; padding: 8px 12px 16px; }
.panel h3 { font-size: 13px; margin: 16px 0 4px; color: var(--jn-muted); }
.panel ul { list-style: none; margin: 0; padding: 0; }
.item { display: block; width: 100%; text-align: left; padding: 8px; margin: 4px 0; border-radius: 8px; border: 1px solid var(--jn-border); background: var(--jn-bg); }
.item:hover { border-color: var(--jn-accent); }
.item .excerpt { display: block; font-style: italic; color: var(--jn-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item[data-state="resolved"] { opacity: .65; }
.orphan { padding: 8px; margin: 4px 0; border-radius: 8px; border: 1px dashed var(--jn-border); }
.switch { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.notice { padding: 8px; border-radius: 8px; background: rgba(127,127,127,.12); font-size: 13px; margin: 8px 0; }
`;

/** Document-level CSS for highlights (light DOM). Only present while comment mode is on. */
export const DOCUMENT_CSS = `
@media screen {
  ::highlight(jamnotate) { background-color: var(--jamnotate-highlight, rgba(250, 204, 21, 0.4)); }
  ::highlight(jamnotate-active) { background-color: var(--jamnotate-highlight-active, rgba(249, 115, 22, 0.45)); }
  mark[data-jamnotate-mark] { background-color: var(--jamnotate-highlight, rgba(250, 204, 21, 0.4)); color: inherit; padding: 0; margin: 0; font: inherit; }
  mark[data-jamnotate-mark][data-active] { background-color: var(--jamnotate-highlight-active, rgba(249, 115, 22, 0.45)); }
}
@media print {
  mark[data-jamnotate-mark] { background: none; color: inherit; }
}
`;
