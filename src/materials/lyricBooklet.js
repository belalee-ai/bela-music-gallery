import * as THREE from 'three';
import { isGroupPortrait } from '../coverCrop.js';

const SIZE = 1024;
const INSET = 84;
// Reserve space on both sides for perspective as the line rolls forwards.
const TEXT_WIDTH = SIZE - 2 * INSET - 72;
const SERIF = 'Georgia, "Hiragino Mincho ProN", "Songti SC", "Noto Serif CJK SC", serif';
const SANS = '"Helvetica Neue", "PingFang SC", "Hiragino Sans", Arial, sans-serif';
const INK = '#221f1a';
const OCHRE = '#b3502f';
const ROW_HEIGHT = 232;
let paper;

function getPaper() {
  if (paper) return paper;
  paper = document.createElement('canvas');
  paper.width = paper.height = SIZE;
  const ctx = paper.getContext('2d');
  const shade = ctx.createLinearGradient(0, 0, SIZE, 180);
  shade.addColorStop(0, '#efe9de');
  shade.addColorStop(0.08, '#fcf9f3');
  shade.addColorStop(0.86, '#f8f5ee');
  shade.addColorStop(1, '#e9e3d9');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgba(60, 41, 23, 0.05)';
  for (let i = 0; i < 17000; i++) {
    ctx.fillRect(Math.random() * SIZE, Math.random() * SIZE, 1.4, 1.4);
  }
  return paper;
}

// Find a balanced one- or two-line setting. Keep words intact in English
// and allow breaks between ideographs, but never before a closing mark.
function typeset(ctx, text, opening) {
  const latin = !/[ぁ-ヿ一-鿿]/u.test(text);
  const breaks = [];
  for (let i = 1; i < text.length; i++) {
    if (/\s/u.test(text[i]) || (!latin && /[ぁ-ヿ一-鿿]/u.test(text[i]))) breaks.push(i);
  }
  const preferred = opening ? 80 : 66;
  for (let size = preferred; size >= 38; size -= 2) {
    const font = `${latin ? '400' : '600'} ${size}px ${SERIF}`;
    ctx.font = font;
    const measured = ctx.measureText(text).width;
    if (measured <= TEXT_WIDTH) return { font, size, lines: [text] };
    if (size > preferred - 6 && measured / size * (preferred - 6) <= TEXT_WIDTH) continue;
    let best = Infinity;
    let lines;
    for (const i of breaks) {
      const a = text.slice(0, i).trim();
      const b = text.slice(i).trim();
      const width = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
      if (width < best && width <= TEXT_WIDTH) {
        best = width;
        lines = [a, b];
      }
    }
    if (lines) return { font, size, lines };
  }
  // The editor also accepts longer personal inscriptions. Fit the available
  // height before resorting to a smaller face, never squeeze a paragraph flat.
  for (let size = 38; size >= 20; size -= 2) {
    const font = `500 ${size}px ${SERIF}`;
    ctx.font = font;
    const lines = [];
    let line = '';
    for (const ch of text.replace(/\s+/g, ' ')) {
      if (ctx.measureText(line + ch).width > TEXT_WIDTH) {
        lines.push(line.trim());
        line = '';
      }
      line += ch;
    }
    lines.push(line.trim());
    if (lines.length * size * 1.32 <= ROW_HEIGHT - 20 || size === 20) {
      return { font, size, lines };
    }
  }
}

export function createLyricPaper(album, cover) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.drawImage(getPaper(), 0, 0);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = '400 94px Georgia, serif';
  ctx.fillText(album.monthNum, INSET - 3, 118);
  ctx.font = '500 25px Menlo, monospace';
  ctx.fillText(`${album.monthShort}   ${album.year}`, INSET + 132, 136);
  for (let i = 0; i < 12; i++) {
    const here = i === Number(album.monthNum) - 1;
    ctx.fillStyle = here ? OCHRE : '#bcb6aa';
    ctx.fillRect(738 + i * 18, here ? 94 : 108, here ? 6 : 3, here ? 46 : 18);
  }

  ctx.fillStyle = 'rgba(60,42,31,.22)';
  ctx.fillRect(INSET, 811, TEXT_WIDTH, 2);
  let x = INSET;
  if (cover) {
    // This is the original square portrait, including the area under the spindle.
    const h = isGroupPortrait(cover.src) ? cover.height * 0.78 : cover.height;
    const w = 110 * cover.width / h;
    ctx.drawImage(cover, 0, 0, cover.width, h, INSET, 850, w, 110);
    x += w + 32;
  }
  ctx.fillStyle = INK;
  ctx.font = `600 39px ${SANS}`;
  ctx.fillText(album.trackTitle, x, 884, SIZE - INSET - x);
  ctx.fillStyle = '#5b574f';
  ctx.font = `400 31px ${SANS}`;
  ctx.fillText(album.artist, x, 938, SIZE - INSET - x);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Typeset just the active preview once. Each line owns a strip of a single
// texture, so scrolling only changes transforms, never uploads new pixels.
function makeAtlas(texts) {
  const canvas = document.createElement('canvas');
  canvas.width = TEXT_WIDTH;
  canvas.height = ROW_HEIGHT * texts.length;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'middle';
  texts.forEach((text, index) => {
    const row = typeset(ctx, text || '·  ·  ·', index === 0);
    const center = ROW_HEIGHT * (index + 0.5);
    ctx.fillStyle = INK;
    ctx.font = row.font;
    row.lines.forEach((line, i) => {
      const y = center + (i - (row.lines.length - 1) / 2) * row.size * 1.32;
      ctx.fillText(line, 0, y, TEXT_WIDTH);
    });
    if (!index) {
      ctx.fillStyle = OCHRE;
      ctx.fillRect(0, center - (row.lines.length === 1 ? 98 : 113), 56, 6);
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function smooth(t) {
  const s = THREE.MathUtils.clamp(t, 0, 1);
  return s * s * (3 - 2 * s);
}

// The next line starts climbing before the downbeat. It overtakes the old
// line at the cue. Deriving the angle from media time also freezes a half-turn
// precisely on pause and supports arbitrary seeks, stalls and preview loops.
function playhead(lines, time, reduceMotion) {
  let active = 0;
  for (let i = 1; i < lines.length; i++) {
    const delta = time - lines[i].time;
    if (!reduceMotion && Math.abs(delta) < 0.32) return i - 1 + smooth(0.5 + delta / 0.64);
    if (delta < 0) break;
    active = i;
  }
  return active;
}

export function createLyricWheel(paperMesh, album) {
  const { lyrics } = album;
  const source = lyrics.lines;
  // In previews with a long instrumental opening keep the signature line
  // until the first vocal entrance, rather than treating it as sung text.
  const lines = source?.[0]?.text === '' ? source.slice(1) : source;
  const texts = [album.memoryQuote || lyrics.hook, ...(lines || []).map((line) => line.text)];
  const atlas = makeAtlas(texts);
  const { width, height } = paperMesh.geometry.parameters;
  const lineWidth = width * TEXT_WIDTH / SIZE;
  const rows = texts.map((_, i) => {
    const geometry = new THREE.PlaneGeometry(lineWidth, height * ROW_HEIGHT / SIZE);
    const uv = geometry.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      uv.setY(j, 1 - (i + 1 - uv.getY(j)) / texts.length);
    }
    const material = new THREE.MeshBasicMaterial({
      map: atlas, transparent: true, depthWrite: false, fog: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    mesh.name = i === 0 ? 'opening-lyric' : 'lyric-line-' + i;
    paperMesh.add(mesh);
    return mesh;
  });

  let revealed = false;
  function update(time, reduceMotion) {
    const singing = time !== null && lines?.length && time >= lines[0].time;
    const cursor = singing ? playhead(lines, time, reduceMotion) : -1;
    if (!singing) revealed = false;
    const reveal = singing ? (revealed || reduceMotion ? 1 : smooth((time - lines[0].time) / 0.48)) : 0;
    if (reveal === 1) revealed = true;
    const lid = paperMesh.material.opacity;
    rows.forEach((row, i) => {
      const opening = i === 0;
      const relative = opening ? -reveal : i - 1 - cursor + (1 - reveal);
      const distance = Math.abs(relative);
      const fade = (opening ? 1 - reveal : reveal) * (1 - smooth((distance - 1) / 0.65));
      row.visible = fade * lid > 0.001;
      if (!row.visible) return;

      // An ellipse in lid-local space, tilted slightly to the right. The
      // centre floats in front of the paper. Both ends roll back towards it.
      const angle = relative * 0.95;
      const recess = 1 - Math.cos(angle);
      const focus = Math.max(0, Math.cos(Math.min(distance, 1.5) * 1.12));
      const scale = 0.54 + 0.46 * focus;
      const left = -lineWidth / 2 + (0.024 + 0.23 * recess) * width;
      row.position.set(
        left + lineWidth * scale / 2,
        height * (0.025 - 0.222 * Math.sin(angle)),
        (0.009 + 0.139 * Math.cos(angle)) * height
      );
      row.rotation.x = angle * 0.54;
      row.scale.setScalar(scale);
      row.material.opacity = lid * fade * (0.58 + 0.42 * focus * focus);
    });
  }

  function dispose() {
    for (const mesh of rows) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    atlas.dispose();
  }

  return { source, update, dispose };
}
