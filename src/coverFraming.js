import { createDiscPrint, drawDiscPhoto, drawHandwritingOverlay, HUB_RADIUS } from './materials/cdTextures.js';

// Keep the spindle fixed. Only the printed image moves, in percentage points
// of the disc diameter, so sender, recipient and local editor agree at any DPR.
export function createCoverFraming(controls, canvas, onChange, withInk = false) {
  controls.innerHTML = `
    <button type="button" class="gs-sign-btn" aria-pressed="false">调整封面</button>
    <input type="range" min="65" max="155" value="100" aria-label="封面缩放">
    <button type="button" class="gs-sign-btn">复位</button>`;
  const [toggle, zoom, reset] = controls.children;
  let disc;
  let photo;
  let printed;
  let printKey;
  let drag;

  function setMoving(moving) {
    canvas.classList.toggle('move-photo', moving);
    canvas.tabIndex = moving ? 0 : -1;
    toggle.hidden = !withInk;
    toggle.textContent = moving ? '回到签名' : '调整封面';
    toggle.setAttribute('aria-pressed', String(moving));
    zoom.hidden = reset.hidden = !moving;
    canvas.setAttribute('aria-label', moving ? '拖动封面或使用方向键，让人脸避开盘芯' : '唱片签名');
    drag = null;
  }

  function setPhoto(target, img) {
    disc = target;
    photo = img;
    controls.hidden = !img;
    zoom.value = disc?.coverFrame?.[2] || 100;
    setMoving(!withInk && !!img);
  }

  function move(x, y, scale) {
    if (!photo) return;
    const limit = (n) => Math.round(Math.max(-40, Math.min(40, n)));
    disc.coverFrame = x || y || scale !== 100 ? [limit(x), limit(y), scale] : null;
    onChange();
  }

  toggle.addEventListener('click', () => setMoving(!canvas.classList.contains('move-photo')));
  reset.addEventListener('click', () => {
    zoom.value = 100;
    move(0, 0, 100);
  });
  zoom.addEventListener('input', () => {
    const [x, y] = disc.coverFrame || [0, 0];
    move(x, y, Number(zoom.value));
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (!canvas.classList.contains('move-photo')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (drag) return;
    canvas.setPointerCapture(event.pointerId);
    const [x, y] = disc.coverFrame || [0, 0];
    drag = { id: event.pointerId, x, y, px: event.clientX, py: event.clientY };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const unit = 100 / canvas.getBoundingClientRect().width;
    move(drag.x + (event.clientX - drag.px) * unit, drag.y + (event.clientY - drag.py) * unit,
      Number(zoom.value));
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  canvas.addEventListener('keydown', (event) => {
    if (!canvas.classList.contains('move-photo') || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    event.stopPropagation();
    const [x, y] = disc.coverFrame || [0, 0];
    move(x + (event.key === 'ArrowRight') - (event.key === 'ArrowLeft'),
      y + (event.key === 'ArrowDown') - (event.key === 'ArrowUp'), Number(zoom.value));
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
      drawDiscPhoto(ctx, w, photo, disc.coverUrl || '', disc.coverFrame);
    } else if (withInk && disc && !disc.coverUrl) {
      const key = JSON.stringify([disc.coverStyle, disc.title, disc.artist, disc.sealText, disc.isReply]);
      if (printKey !== key) {
        printKey = key;
        printed = createDiscPrint({
          id: 'signature', style: 'gift-' + disc.coverStyle, title: disc.title,
          artist: disc.artist, isReply: disc.isReply, catalog: 'SINGLE · 01',
          moodTag: disc.sealText || (disc.isReply ? '回刻赠礼' : '单曲情书'),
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

  return { setPhoto, draw };
}
