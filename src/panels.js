// The editor and gift booklet sit above a live WebGL scene. Keep its controls
// out of the tab order without interrupting rendering or losing keyboard focus.
let beforeOpen;

// Keep secondary fields reachable inside both the short landscape scroller
// and the single-column booklet on phones.
for (const details of document.querySelectorAll('.editor-drawer details, .gs-modal details')) {
  details.addEventListener('toggle', () => {
    if (details.open) details.scrollIntoView({ block: 'nearest' });
  });
}

export function setPanelOpen(panel, open) {
  if (open === !panel.classList.contains('hidden')) return;
  if (open) beforeOpen = document.activeElement;
  for (const element of document.body.children) {
    if (element !== panel && element.id !== 'app-toast') element.inert = open;
  }
  panel.classList.toggle('hidden', !open);
  if (open) panel.querySelector('[data-close]')?.focus({ preventScroll: true });
  else beforeOpen?.focus({ preventScroll: true });
}
