import { setPanelOpen } from './panels.js';

// Taps, keyboard activation and a pull on the wax share one opening.
// A short, abandoned pull may still generate a synthetic click on touch.
function bindRibbon(button, open) {
  let start, dragged;
  button.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || button.disabled) return;
    dragged = false;
    start = { id: e.pointerId, x: e.clientX, width: button.offsetWidth };
    button.setPointerCapture(e.pointerId);
  });
  button.addEventListener('pointermove', e => {
    if (e.pointerId !== start?.id) return;
    const dx = e.clientX - start.x;
    if (!dragged && Math.abs(dx) < 7) return;
    dragged = true;
    button.classList.add('pulling');
    button.style.setProperty('--draw', Math.max(0, Math.min(60, 100 * dx / start.width)) + '%');
  });
  function release(e) {
    if (e.pointerId !== start?.id) return;
    const commit = e.type === 'pointerup' && dragged && e.clientX - start.x >= start.width * .19;
    start = null;
    button.classList.remove('pulling');
    button.style.removeProperty('--draw');
    if (commit) open();
  }
  button.addEventListener('pointerup', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('click', e => {
    if (!dragged || !e.detail) open();
  });
}

// Only the address and enclosed note are public on arrival. Never use the
// sleeve art, a track title or the private inside message to fill a blank.
export function addressMailer(panel, gift) {
  const button = panel.querySelector('#btn-open-gift-curtain');
  const sleeve = panel.querySelector('.gift-mailer');
  const letter = panel.querySelector('.gift-letter');
  const name = panel.querySelector('#gift-env-name');
  name.textContent = gift.to;
  for (const [id, text] of [['greeting', gift.greeting], ['from', gift.from]]) {
    const line = panel.querySelector('#gift-env-' + id);
    line.textContent = text;
    line.hidden = !text;
  }
  panel.dataset.room = gift.studio;
  setPanelOpen(panel, true);
  panel.focus({ preventScroll: true });

  // Fit the actual glyphs, including mixed Chinese and Latin names. Leave
  // the ribbon outside the scroller for long letters on landscape phones.
  function shadeEdges() {
    const remaining = letter.scrollHeight - letter.clientHeight - letter.scrollTop;
    letter.style.setProperty('--above', letter.scrollTop > 2 ? '16px' : '0px');
    letter.style.setProperty('--below', remaining > 2 ? '16px' : '0px');
  }
  letter.addEventListener('scroll', shadeEdges, { passive: true });
  const fit = new ResizeObserver(() => {
    sleeve.style.removeProperty('--overflow');
    letter.removeAttribute('tabindex');
    for (const setting of ['regular', 'compact', 'long']) {
      letter.dataset.fit = setting;
      if (letter.scrollHeight <= letter.clientHeight + 1) break;
    }
    const overflow = letter.scrollHeight - letter.clientHeight;
    if (overflow > 1) sleeve.style.setProperty('--overflow', (overflow + 4) + 'px');
    if (letter.scrollHeight > letter.clientHeight + 1) {
      letter.tabIndex = 0;
      shadeEdges();
    }
  });
  fit.observe(panel);

  return function enable(onOpen) {
    button.disabled = false;
    bindRibbon(button, async () => {
      if (button.disabled) return;
      button.disabled = true;
      fit.disconnect();
      panel.classList.add('unwrapping');
      onOpen();
      // The room stays inert until the paper has cleared the screen.
      await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
      setPanelOpen(panel, false);
    });
  };
}
