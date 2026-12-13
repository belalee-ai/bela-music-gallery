import { createDiscPrint, drawDiscPhoto, drawHandwritingOverlay, HUB_RADIUS, photoCenter } from './materials/cdTextures.js';
import { MIN_ZOOM, MAX_ZOOM, normalizeCoverFrame } from './coverCrop.js';

export function createCoverFraming(controls, canvas, onChange, withInk = false) {
  controls.innerHTML = `
    <button type="button" aria-label="缩小封面">−</button>
    <input type="range" min="${MIN_ZOOM}" max="${MAX_ZOOM}" value="100" aria-label="封面缩放">
    <button type="button" aria-label="放大封面">+</button>
    <output>100%</output>
    <button type="button" class="gs-sign-btn">复位</button>`;
  const [minus, zoom, plus, percent, reset] = controls.children;
  const pointers = new Map();
  let disc, photo, cover, printed, printKey, start;

  function setMoving(moving) {
    pointers.clear();
    const active = !!photo && moving;
    controls.hidden = !active;
    canvas.classList.toggle('move-photo', active);
    canvas.tabIndex = active ? 0 : -1;
    canvas.setAttribute('aria-label', active
      ? '拖动或用方向键移动封面，用双指、滚轮或加减键缩放' : '唱片签名');
  }

  function updateZoom() {
    const value = disc.coverFrame?.[2] ?? 100;
    zoom.value = value;
    percent.textContent = value + '%';
    zoom.setAttribute('aria-valuetext', percent.textContent);
    minus.disabled = value <= MIN_ZOOM;
    plus.disabled = value >= MAX_ZOOM;
  }

  function setPhoto(target, img, source = target.coverUrl) {
    disc = target;
    photo = img;
    cover = source || '';
    updateZoom();
    setMoving(!withInk);
  }

  function move(x, y, scale) {
    if (!photo) return;
    const next = normalizeCoverFrame([x, y, scale]);
    const current = disc.coverFrame;
    if ((!next && !current) || next?.every((n, i) => n === current?.[i])) return;
    disc.coverFrame = next;
    updateZoom();
    onChange();
  }

  function resize(scale) {
    const [x, y] = disc.coverFrame || [0, 0];
    move(x, y, scale);
  }

  minus.addEventListener('click', () => resize(Number(zoom.value) - 10));
  plus.addEventListener('click', () => resize(Number(zoom.value) + 10));
  reset.addEventListener('click', () => move(0, 0, 100));
  zoom.addEventListener('input', () => resize(Number(zoom.value)));

  // Re-anchor on every finger count change, including the return to one
  // finger after a pinch, so the artwork never jumps under the hand.
  function gesture() {
    const [a, b = a] = pointers.values();
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      span: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) };
  }

  function anchorAt({ x, y, span }) {
    const rect = canvas.getBoundingClientRect();
    const unit = 100 / rect.width;
    const [cx, cy] = photoCenter(cover);
    const [dx, dy, scale] = disc.coverFrame || [0, 0, 100];
    return { x, y, span, dx, dy, scale, unit,
      offsetX: (x - rect.left) * unit - cx * 100 - dx,
      offsetY: (y - rect.top) * unit - cy * 100 - dy };
  }

  function zoomAt(a, scale, x = a.x, y = a.y) {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(scale)));
    const shift = 1 - next / a.scale;
    move(a.dx + (x - a.x) * a.unit + a.offsetX * shift,
      a.dy + (y - a.y) * a.unit + a.offsetY * shift, next);
  }

  canvas.addEventListener('pointerdown', event => {
    if (controls.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (pointers.size >= 2 || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    start = anchorAt(gesture());
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, event);
    const g = gesture();
    zoomAt(start, start.scale * g.span / start.span, g.x, g.y);
  });
  function endGesture(e) {
    if (pointers.delete(e.pointerId) && pointers.size) start = anchorAt(gesture());
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, endGesture);
  }
  canvas.addEventListener('wheel', event => {
    if (controls.hidden || !event.deltaY) return;
    event.preventDefault();
    const amount = event.deltaMode ? 5 : Math.min(10, Math.max(1, Math.abs(event.deltaY) * 0.1));
    zoomAt(anchorAt({ x: event.clientX, y: event.clientY }), Number(zoom.value) - Math.sign(event.deltaY) * amount);
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    if (controls.hidden || event.ctrlKey || event.metaKey) return;
    const [x, y, scale] = disc.coverFrame || [0, 0, 100];
    const d = event.shiftKey ? 5 : 1;
    switch (event.key) {
      case 'ArrowRight': move(x + d, y, scale); break;
      case 'ArrowLeft': move(x - d, y, scale); break;
      case 'ArrowDown': move(x, y + d, scale); break;
      case 'ArrowUp': move(x, y - d, scale); break;
      case '+': case '=': resize(scale + 10); break;
      case '-': resize(scale - 10); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  });

  function draw(background) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const c = w / 2;
    ctx.clearRect(0, 0, w, w);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, w * 0.496, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, w);
    if (photo) {
      drawDiscPhoto(ctx, w, photo, cover, disc.coverFrame);
    } else if (withInk && disc && !disc.coverUrl) {
      const key = JSON.stringify([disc.coverStyle, disc.title, disc.artist, disc.sealText, disc.isReply]);
      if (printKey !== key) {
        printKey = key;
        printed = createDiscPrint({
          id: 'signature', style: 'gift-' + disc.coverStyle, title: disc.title,
          artist: disc.artist, isReply: disc.isReply, catalog: 'SINGLE · 01',
          moodTag: disc.sealText || (disc.isReply ? '回赠唱片' : '单曲情书'),
        });
      }
      ctx.drawImage(printed, 0, 0, w, w);
    }
    ctx.strokeStyle = 'rgba(75,67,56,0.28)';
    ctx.lineWidth = 3;
    ctx.stroke();
    drawHandwritingOverlay(ctx, w, disc?.handwriting);
    for (const [radius, fill] of [[HUB_RADIUS, '#cbc9c3'], [0.064, '#898984']]) {
      ctx.beginPath();
      ctx.arc(c, c, w * radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  return { setPhoto, setMoving, draw };
}
