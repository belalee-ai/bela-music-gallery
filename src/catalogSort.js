// The month numbers stay on the page. Only the printed records move.
export function enableCatalogSort(list, rows, onMove) {
  const prints = rows.map(row => row.querySelector('.catalog-record'));
  const status = document.getElementById('catalog-status');
  let drag, scrollFrame, ignoreClick = false;

  function commit(from, to) {
    if (from === to) return;
    onMove(from, to);
    rows[to].focus({ preventScroll: true });
    rows[to].scrollIntoView({ block: 'nearest' });
    status.textContent = rows[to].querySelector('strong').textContent + '已移到' + (to + 1) + '月';
  }

  function position() {
    const { from, height, top, bottom, start, y, offset } = drag;
    const min = top - start + offset;
    const max = bottom - start + offset - height;
    const travel = Math.max(min, Math.min(max, y - start)) + list.scrollTop - drag.scroll;
    const to = Math.max(0, Math.min(rows.length - 1, from + Math.round(travel / height)));
    prints[from].style.transform = 'translateY(' + travel + 'px)';
    drag.travel = travel;
    if (to === drag.to) return;
    drag.to = to;
    rows.forEach((row, i) => {
      row.classList.toggle('drop-month', i === to);
      if (i === from) return;
      const shift = from < i && i <= to ? -height : to <= i && i < from ? height : 0;
      prints[i].style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  }

  function scroll(now) {
    if (!drag?.moving) return;
    const { y, top, bottom, height } = drag;
    const edge = Math.min(height, (bottom - top) / 3);
    const speed = Math.max(-1, Math.min(1,
      (Math.max(0, y - bottom + edge) - Math.max(0, top + edge - y)) / edge));
    const dt = Math.min(48, now - drag.last);
    drag.last = now;
    if (speed) {
      list.scrollTop += speed * dt * .56;
      position();
    }
    scrollFrame = requestAnimationFrame(scroll);
  }

  function finish(drop) {
    if (!drag) return;
    const { from, to, moving, id, travel, height } = drag;
    drag = null;
    cancelAnimationFrame(scrollFrame);
    if (rows[from].hasPointerCapture(id)) rows[from].releasePointerCapture(id);
    if (!moving) return;
    // Pointer capture can still produce a click after a drag. A fresh press
    // or a keyboard click can always open a record.
    ignoreClick = true;
    list.classList.remove('sorting');
    rows.forEach((row, i) => {
      row.classList.remove('drop-month', 'lifted');
      prints[i].style.removeProperty('transform');
    });
    if (drop) commit(from, to);
    const slot = drop ? to : from;
    const distance = travel - (slot - from) * height;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      prints[slot].animate([
        { transform: 'translateY(' + distance + 'px)', background: 'var(--tint)' },
        { transform: 'none', background: 'transparent' },
      ], { duration: 210, easing: 'cubic-bezier(.2,.75,.2,1)' });
    }
  }

  list.addEventListener('pointerdown', e => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    ignoreClick = false;
    const row = e.target.closest('.drawer-month-btn');
    // On phones the title and artwork stay available for native scrolling.
    if (!row || (e.pointerType !== 'mouse' && !e.target.closest('.catalog-grip'))) return;
    const from = rows.indexOf(row);
    const { top, bottom } = list.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    drag = { from, to: -1, top, bottom, height: rect.height, offset: e.clientY - rect.top,
      scroll: list.scrollTop, start: e.clientY, id: e.pointerId };
    row.setPointerCapture(e.pointerId);
  });
  list.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moving) {
      if (Math.abs(e.clientY - drag.start) < 5) return;
      drag.moving = true;
      drag.last = performance.now();
      list.classList.add('sorting');
      rows[drag.from].classList.add('lifted');
      scrollFrame = requestAnimationFrame(scroll);
    }
    drag.y = e.clientY;
    position();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    list.addEventListener(type, e => {
      if (drag?.id === e.pointerId) finish(type === 'pointerup');
    });
  }
  list.addEventListener('click', e => {
    if (!ignoreClick || e.detail === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  list.addEventListener('keydown', e => {
    if (drag || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const from = rows.indexOf(e.target);
    if (from < 0) return;
    e.preventDefault();
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (rows[to]) commit(from, to);
  });
  window.addEventListener('keydown', e => {
    if (drag && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    }
  }, true);
  const cancel = () => finish(false);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  return cancel;
}
