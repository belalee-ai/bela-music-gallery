import * as THREE from 'three';

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Generates authentic fine silkscreen / matte paper grain over a canvas
 */
function addSubtleGrain(ctx, size, rand, alpha = 0.045) {
  ctx.save();
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * alpha})`;
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  ctx.restore();
}

/**
 * Draws circular micro-typography around the CD perimeter
 */
function drawPerimeterPrint(ctx, cx, cy, radius, text, color = 'rgba(255,255,255,0.52)') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = '600 13px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = text.split('');
  const totalAngle = Math.PI * 1.15;
  const startAngle = -Math.PI * 0.5 - totalAngle * 0.5;
  const step = totalAngle / Math.max(1, chars.length - 1);
  chars.forEach((ch, idx) => {
    const a = startAngle + idx * step;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.rotate(a + Math.PI * 0.5);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

/**
 * Paints the authentic metallic clamping ring & clear inner hub edge
 */
function drawCdCenterHardware(ctx, size) {
  const cx = size / 2;
  const cy = size / 2;

  // Metallic silver clamping ring
  const ringGrad = ctx.createRadialGradient(cx, cy, size * 0.145, cx, cy, size * 0.195);
  ringGrad.addColorStop(0, 'rgba(180,185,195,0.88)');
  ringGrad.addColorStop(0.35, 'rgba(235,238,244,0.92)');
  ringGrad.addColorStop(0.7, 'rgba(130,136,148,0.86)');
  ringGrad.addColorStop(1, 'rgba(70,74,82,0.55)');

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.188, 0, Math.PI * 2);
  ctx.arc(cx, cy, size * 0.142, 0, Math.PI * 2, true);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Stacking ridge fine circle
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.165, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle dark rim around outer disc edge
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.496, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function paintAlbumArtwork(ctx, size, album, rand) {
  const cx = size / 2;
  const cy = size / 2;

  switch (album.style) {
    case 'collage': {
      // Bold modernist typographic sign-block collage (inspired by reference CD)
      const sky = ctx.createLinearGradient(0, 0, 0, size);
      sky.addColorStop(0, '#5a94bd');
      sky.addColorStop(0.42, '#86b5d4');
      sky.addColorStop(1, '#263947');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, size, size);

      // Subtle painted sky strokes
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = `rgba(255,255,255,${rand() * 0.14})`;
        ctx.fillRect(rand() * size, rand() * size * 0.48, 25 + rand() * 80, 4 + rand() * 14);
      }

      const palette = ['#d8432e', '#f0a22e', '#2d7ea3', '#e9dec7', '#262b30', '#5a8f63', '#c83b4b', '#4169a8'];
      const words = [
        'SIGNAL', 'VIDEO', 'RADIO', 'NOISE', 'ANALOG', 'COLOR', 'SOUND', 'TAPE',
        'STEREO', 'STATIC', 'DRIFT', 'ECHO', 'LIVE', 'PULSE', 'NIGHT', 'WAVE',
        'MONO', 'SHIFT', 'OPEN', 'PLAY', 'TRACK', 'LOOP', 'LIGHT', 'GLASS',
      ];
      ctx.save();
      let idx = 0;
      for (let row = 0; row < 8; row++) {
        const y = size * 0.34 + row * 74;
        let x = 40;
        while (x < size - 60) {
          const w = 105 + rand() * 135;
          const h = 60 + rand() * 16;
          const angle = (rand() - 0.5) * 0.14;
          const bg = palette[Math.floor(rand() * palette.length)];
          ctx.save();
          ctx.translate(x + w * 0.5, y + h * 0.5);
          ctx.rotate(angle);
          ctx.fillStyle = bg;
          ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
          ctx.strokeStyle = 'rgba(15,15,18,0.65)';
          ctx.lineWidth = 3;
          ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
          ctx.fillStyle = bg === '#e9dec7' || bg === '#f0a22e' ? '#17191c' : '#f4efe6';
          ctx.font = `900 ${Math.floor(26 + rand() * 14)}px "Helvetica Neue", Arial, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(words[idx % words.length], 0, 2);
          ctx.restore();
          x += w - 6;
          idx++;
        }
      }
      ctx.restore();
      break;
    }

    case 'rainbow-type': {
      // Dark canvas with vibrant chromatic overlapping typography & nebula glow
      ctx.fillStyle = '#0d0e13';
      ctx.fillRect(0, 0, size, size);

      const blobs = [
        { x: 0.3, y: 0.35, r: 0.36, c: 'rgba(255, 86, 48, 0.55)' },
        { x: 0.68, y: 0.32, r: 0.34, c: 'rgba(56, 182, 255, 0.52)' },
        { x: 0.52, y: 0.66, r: 0.38, c: 'rgba(255, 200, 55, 0.48)' },
        { x: 0.28, y: 0.72, r: 0.3, c: 'rgba(198, 70, 255, 0.45)' },
      ];
      blobs.forEach((b) => {
        const g = ctx.createRadialGradient(b.x * size, b.y * size, 10, b.x * size, b.y * size, b.r * size);
        g.addColorStop(0, b.c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      });

      const colors = ['#ff5938', '#ffbd39', '#45d9fd', '#d6f542', '#ff64a6', '#ffffff'];
      const lines = ['IN SPECTRUM', 'VESPERA /', 'CHROMATIC', 'RAINBOWS', 'IN SPECTRUM', 'STEREO / 02'];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => {
        const y = 165 + i * 135;
        ctx.font = '800 88px "Helvetica Neue", Arial, sans-serif';
        ctx.fillStyle = colors[i % colors.length];
        ctx.globalAlpha = 0.88;
        ctx.fillText(line, cx + (rand() - 0.5) * 30, y);
      });
      ctx.globalAlpha = 1;
      break;
    }

    case 'alpine': {
      // Crisp glacial white & slate blue fractured mountain horizon
      const bg = ctx.createLinearGradient(0, 0, 0, size);
      bg.addColorStop(0, '#131820');
      bg.addColorStop(0.32, '#222b38');
      bg.addColorStop(0.36, '#dce6f0');
      bg.addColorStop(0.74, '#f3f7fa');
      bg.addColorStop(1, '#9fb6ca');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      // Jagged alpine peaks
      ctx.fillStyle = '#141921';
      ctx.beginPath();
      ctx.moveTo(0, size * 0.44);
      const pts = [0.1, 0.22, 0.34, 0.48, 0.62, 0.76, 0.88, 1.0];
      pts.forEach((p, idx) => {
        const py = idx % 2 === 0 ? size * (0.28 + rand() * 0.08) : size * (0.42 + rand() * 0.06);
        ctx.lineTo(p * size, py);
      });
      ctx.lineTo(size, size * 0.46);
      ctx.lineTo(0, size * 0.46);
      ctx.closePath();
      ctx.fill();

      // Glacial ice slashes across bottom
      for (let i = 0; i < 45; i++) {
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(42, 65, 92, 0.38)' : 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 2 + rand() * 8;
        ctx.beginPath();
        const sx = rand() * size;
        const sy = size * 0.45 + rand() * size * 0.55;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand() - 0.5) * 180, sy + (rand() - 0.2) * 150);
        ctx.stroke();
      }

      // Red accent streak + bold Swiss header
      ctx.fillStyle = '#c83e37';
      ctx.fillRect(size * 0.55, size * 0.39, 170, 12);

      ctx.fillStyle = '#f4f7fb';
      ctx.font = '800 72px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ALPINE', cx, size * 0.22);
      ctx.font = '500 24px "SF Mono", monospace';
      ctx.fillStyle = 'rgba(220,235,250,0.72)';
      ctx.fillText('NOCTURNE LAB · 03', cx, size * 0.285);
      break;
    }

    case 'coral-minimal': {
      // Minimalist two-tone vermilion coral & matte obsidian (inspired by Amnesiac)
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, size, size);

      // Lower coral block
      const coralGrad = ctx.createLinearGradient(0, size * 0.36, size, size);
      coralGrad.addColorStop(0, '#f07163');
      coralGrad.addColorStop(0.6, '#e65a4f');
      coralGrad.addColorStop(1, '#c9433a');
      ctx.fillStyle = coralGrad;
      ctx.fillRect(0, size * 0.37, size, size * 0.63);

      // Subtle distressed book-cloth lines
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = `rgba(0,0,0,${rand() * 0.08})`;
        ctx.fillRect(0, rand() * size, size, 1.5);
      }

      // Minimal line-art emblem in bottom center
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, size * 0.78, 44, 0, Math.PI * 2);
      ctx.moveTo(cx - 28, size * 0.78 - 10);
      ctx.lineTo(cx + 28, size * 0.78 - 10);
      ctx.moveTo(cx - 16, size * 0.78 + 14);
      ctx.lineTo(cx + 16, size * 0.78 + 14);
      ctx.stroke();

      ctx.fillStyle = '#f3dfd6';
      ctx.font = '700 44px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AMNESIA TAPE', cx, size * 0.23);
      break;
    }

    case 'amber-sun': {
      // Warm golden-amber radial sun disc with vintage label rings
      const bg = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.52);
      bg.addColorStop(0, '#fff3c4');
      bg.addColorStop(0.45, '#f2c14e');
      bg.addColorStop(0.82, '#d88c27');
      bg.addColorStop(1, '#9c5218');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      // Vintage sunburst rays
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 36; i++) {
        ctx.rotate((Math.PI * 2) / 36);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,230,0.16)' : 'rgba(130,60,10,0.08)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(size * 0.52, -16);
        ctx.lineTo(size * 0.52, 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Halftone retro rings
      ctx.strokeStyle = 'rgba(42, 24, 12, 0.35)';
      ctx.lineWidth = 3;
      [0.26, 0.38, 0.45].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, size * r, 0, Math.PI * 2);
        ctx.stroke();
      });

      ctx.fillStyle = '#251a12';
      ctx.font = '800 68px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('GOLDEN HOUR', cx, size * 0.25);
      ctx.font = '600 24px "SF Mono", monospace';
      ctx.fillText('SORA & THE TAPE · 1995', cx, size * 0.8);
      break;
    }

    case 'editorial': {
      // High-contrast magazine print with cream tone, sculptural shadow & bold crimson headline
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#f2e8dc');
      grad.addColorStop(0.55, '#dfd0be');
      grad.addColorStop(1, '#262326');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Sculptural abstract silhouette
      const glow = ctx.createRadialGradient(cx, size * 0.44, 30, cx, size * 0.44, size * 0.36);
      glow.addColorStop(0, '#fff7ed');
      glow.addColorStop(0.55, '#c7b29e');
      glow.addColorStop(1, 'rgba(38,35,38,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, size * 0.44, size * 0.32, 0, Math.PI * 2);
      ctx.fill();

      // Crisp crimson & obsidian Swiss band
      ctx.fillStyle = '#cf372b';
      ctx.fillRect(size * 0.08, size * 0.62, size * 0.84, 96);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 76px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AURA MONO', cx, size * 0.67);

      ctx.fillStyle = '#201e20';
      ctx.font = '700 26px "SF Mono", monospace';
      ctx.fillText('HIGH & DRY // EDITION 06', cx, size * 0.79);
      break;
    }

    case 'botanic': {
      // Deep emerald ink with woodcut layered strokes & amber sparks
      ctx.fillStyle = '#121916';
      ctx.fillRect(0, 0, size, size);

      const tones = ['#2e5e46', '#4c956c', '#d67b3c', '#e6b85c', '#1e3a2f'];
      for (let i = 0; i < 95; i++) {
        ctx.strokeStyle = tones[Math.floor(rand() * tones.length)];
        ctx.lineWidth = 8 + rand() * 24;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.45 + rand() * 0.45;
        ctx.beginPath();
        const x1 = rand() * size;
        const y1 = rand() * size;
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(
          x1 + (rand() - 0.5) * 260,
          y1 + (rand() - 0.5) * 260,
          x1 + (rand() - 0.5) * 340,
          y1 + (rand() - 0.5) * 340
        );
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#f2f7ec';
      ctx.font = '900 66px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LIMBS OF', cx, size * 0.25);
      ctx.fillText('LIGHT', cx, size * 0.8);
      break;
    }

    case 'spring-bloom': {
      // Soft sakura blush & warm cream risograph botanical circles
      const bg = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.56);
      bg.addColorStop(0, '#fff7f4');
      bg.addColorStop(0.5, '#f2d3d6');
      bg.addColorStop(1, '#cf7d8a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 28; i++) {
        const px = size * (0.14 + rand() * 0.72);
        const py = size * (0.14 + rand() * 0.72);
        const r = 34 + rand() * 88;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(225, 114, 134, 0.24)'
            : i % 3 === 1
            ? 'rgba(255, 250, 245, 0.38)'
            : 'rgba(130, 168, 140, 0.2)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(72, 38, 44, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#3b2126';
      ctx.font = '700 66px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(album.title, cx, size * 0.26);
      ctx.font = '600 23px "SF Mono", monospace';
      ctx.fillText(`${album.catalog} · ${album.artist.toUpperCase()}`, cx, size * 0.79);
      break;
    }

    case 'cobalt-wave': {
      // Deep Mediterranean cobalt ocean bands & sunlit cyan foam
      const bg = ctx.createLinearGradient(0, 0, 0, size);
      bg.addColorStop(0, '#102442');
      bg.addColorStop(0.45, '#1d4d82');
      bg.addColorStop(0.76, '#4895d4');
      bg.addColorStop(1, '#cce7ff');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      for (let row = 0; row < 12; row++) {
        const baseY = size * (0.28 + row * 0.062);
        ctx.strokeStyle = row % 2 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(132, 212, 255, 0.34)';
        ctx.lineWidth = 4 + (row % 3) * 3;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 24) {
          const y = baseY + Math.sin(x * 0.015 + row * 0.9) * 18;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Crisp summer sun circle
      ctx.fillStyle = '#fff3d1';
      ctx.beginPath();
      ctx.arc(size * 0.72, size * 0.26, 54, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f2f8ff';
      ctx.font = '900 68px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(album.title, cx, size * 0.25);
      ctx.font = '600 24px "SF Mono", monospace';
      ctx.fillStyle = '#112540';
      ctx.fillText(`${album.catalog} · SUMMER EDITION`, cx, size * 0.8);
      break;
    }

    case 'terracotta-arch': {
      // Mid-century autumn bauhaus arches in clay, burnt sienna, ochre & warm sand
      ctx.fillStyle = '#efe3d0';
      ctx.fillRect(0, 0, size, size);

      // Large terracotta arch
      ctx.fillStyle = '#c45b33';
      ctx.beginPath();
      ctx.arc(cx, size * 0.56, size * 0.36, Math.PI, 0);
      ctx.lineTo(cx + size * 0.36, size);
      ctx.lineTo(cx - size * 0.36, size);
      ctx.closePath();
      ctx.fill();

      // Nested golden-ochre arch
      ctx.fillStyle = '#e09f3e';
      ctx.beginPath();
      ctx.arc(cx, size * 0.62, size * 0.24, Math.PI, 0);
      ctx.lineTo(cx + size * 0.24, size);
      ctx.lineTo(cx - size * 0.24, size);
      ctx.closePath();
      ctx.fill();

      // Deep espresso geometric stripe
      ctx.fillStyle = '#2d1e18';
      ctx.fillRect(0, size * 0.68, size, 32);

      ctx.fillStyle = '#2d1e18';
      ctx.font = '800 64px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(album.title, cx, size * 0.22);
      ctx.fillStyle = '#fff4e4';
      ctx.font = '600 22px "SF Mono", monospace';
      ctx.fillText(`${album.catalog} · ${album.artist.toUpperCase()}`, cx, size * 0.81);
      break;
    }

    case 'champagne-finale': {
      // Year-end midnight obsidian with champagne-gold astronomical rings & starburst
      const bg = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.54);
      bg.addColorStop(0, '#2a241d');
      bg.addColorStop(0.55, '#141318');
      bg.addColorStop(1, '#08080b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      // Champagne gold concentric fine orbit lines
      [0.24, 0.31, 0.39, 0.44].forEach((r, idx) => {
        ctx.strokeStyle = idx % 2 === 0 ? 'rgba(235, 200, 125, 0.55)' : 'rgba(235, 200, 125, 0.22)';
        ctx.lineWidth = idx === 2 ? 3 : 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, size * r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Tiny gold starlight dots
      for (let i = 0; i < 90; i++) {
        const a = rand() * Math.PI * 2;
        const dist = size * (0.2 + rand() * 0.27);
        const sx = cx + Math.cos(a) * dist;
        const sy = cy + Math.sin(a) * dist;
        ctx.fillStyle = `rgba(248, 224, 160, ${0.25 + rand() * 0.7})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.2 + rand() * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#f3d896';
      ctx.font = '700 58px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(album.title, cx, size * 0.25);
      ctx.font = '600 22px "SF Mono", monospace';
      ctx.fillStyle = 'rgba(243, 216, 150, 0.75)';
      ctx.fillText('12 · DEC  ·  2026 FINALE', cx, size * 0.8);
      break;
    }

    case 'moon-wash':
    default: {
      // Pearl-white & silver ink-wash minimal texture (inspired by A Moon Shaped Pool)
      ctx.fillStyle = '#e7eaee';
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 160; i++) {
        const g = ctx.createRadialGradient(
          rand() * size,
          rand() * size,
          4,
          rand() * size,
          rand() * size,
          60 + rand() * 180
        );
        const shade = Math.floor(25 + rand() * 110);
        g.addColorStop(0, `rgba(${shade},${shade + 5},${shade + 12},${0.06 + rand() * 0.14})`);
        g.addColorStop(1, 'rgba(231,234,238,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }

      // Fine silver-grey architectural crosshairs
      ctx.strokeStyle = 'rgba(35, 42, 52, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, 80);
      ctx.lineTo(cx, size - 80);
      ctx.moveTo(80, cy);
      ctx.lineTo(size - 80, cy);
      ctx.stroke();

      ctx.fillStyle = '#1b1f26';
      ctx.font = '300 54px "Helvetica Neue", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('A MOON POOL', cx, size * 0.26);
      ctx.font = '500 22px "SF Mono", monospace';
      ctx.fillStyle = 'rgba(27,31,38,0.62)';
      ctx.fillText('HANA TAKAHASHI · 08', cx, size * 0.78);
      break;
    }
  }

  addSubtleGrain(ctx, size, rand, 0.055);
  drawPerimeterPrint(
    ctx,
    cx,
    cy,
    size * 0.458,
    `${album.catalog} · ${album.title} · ${album.artist.toUpperCase()} · COMPACT DISC DIGITAL AUDIO`,
    album.style === 'moon-wash' || album.style === 'amber-sun'
      ? 'rgba(20,20,24,0.52)'
      : 'rgba(255,255,255,0.55)'
  );
  drawCdCenterHardware(ctx, size);
}

/**
 * Creates a high-resolution procedural CD front print texture
 */
export function createDiscLabelTexture(album) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(hashString(album.id));

  paintAlbumArtwork(ctx, size, album, rand);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Turns a user-uploaded Image into a fitted circular CD label texture with center ring
 */
export function createDiscTextureFromImage(img, album) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Center-crop cover image cleanly to square
  const side = Math.min(img.width, img.height);
  const sx = (img.width - side) * 0.5;
  const sy = (img.height - side) * 0.5;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

  drawPerimeterPrint(
    ctx,
    size / 2,
    size / 2,
    size * 0.458,
    `${album.catalog} · ${album.title} · CUSTOM DISC · COMPACT DISC DIGITAL AUDIO`,
    'rgba(255,255,255,0.65)'
  );
  drawCdCenterHardware(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered, faded-ink paper spine insert texture (pulled off the shelf for years!)
 */
export function createSpineTexture(album) {
  const w = 256;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(hashString(album.id + '-spine'));

  // Base aged paper background
  ctx.fillStyle = album.spineBg;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical paper aging / faded ink blotches
  for (let i = 0; i < 60; i++) {
    const g = ctx.createRadialGradient(
      rand() * w,
      rand() * h,
      2,
      rand() * w,
      rand() * h,
      20 + rand() * 80
    );
    g.addColorStop(0, `rgba(218, 206, 186, ${0.025 + rand() * 0.045})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Accent color header block near top of spine
  ctx.fillStyle = album.accent;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(28, 36, w - 56, 76);
  ctx.globalAlpha = 1;

  // Tiny month badge inside header (e.g. 08 / AUG)
  ctx.fillStyle = '#0e0e11';
  ctx.font = '800 30px "SF Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(album.monthNum || album.catalog, w / 2, 64);
  ctx.font = '700 17px "SF Mono", monospace';
  ctx.fillText(album.monthShort || '', w / 2, 95);

  // Vertical title & artist (rotated 90deg like real CD spines)
  ctx.save();
  ctx.translate(w / 2, h * 0.52);
  ctx.rotate(Math.PI / 2);

  // Slight faded-ink alpha
  ctx.fillStyle = album.spineFg;
  ctx.globalAlpha = 0.9;
  ctx.font = '700 38px "Helvetica Neue", "PingFang SC", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(album.title, -62, 0);

  ctx.globalAlpha = 0.58;
  ctx.font = '500 26px "Helvetica Neue", "PingFang SC", Arial, sans-serif';
  ctx.fillText(album.moodTag ? `${album.artist} · ${album.moodTag}` : album.artist, 220, 0);
  ctx.restore();

  // Bottom mini month/year stamp
  ctx.strokeStyle = album.spineFg;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  ctx.strokeRect(52, h - 102, w - 104, 54);
  ctx.fillStyle = album.spineFg;
  ctx.font = '700 20px "PingFang SC", "SF Mono", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(album.monthZh || album.year, w / 2, h - 75);
  ctx.globalAlpha = 1;

  // Scuffed & creased paper edges — higher playCount means more authentic shelf wear!
  const wearScale = Math.min(1.6, 0.7 + (album.playCount || 50) / 85);
  const leftEdge = ctx.createLinearGradient(0, 0, 26, 0);
  leftEdge.addColorStop(0, `rgba(235, 224, 206, ${0.32 * wearScale})`);
  leftEdge.addColorStop(0.5, 'rgba(20, 18, 16, 0.25)');
  leftEdge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, 26, h);

  const rightEdge = ctx.createLinearGradient(w, 0, w - 26, 0);
  rightEdge.addColorStop(0, `rgba(235, 224, 206, ${0.3 * wearScale})`);
  rightEdge.addColorStop(0.5, 'rgba(20, 18, 16, 0.25)');
  rightEdge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(w - 26, 0, 26, h);

  // Micro scuff ticks along fold edges
  const scuffCount = Math.floor(180 * wearScale);
  for (let i = 0; i < scuffCount; i++) {
    const edgeX = rand() > 0.5 ? rand() * 14 : w - rand() * 14;
    const edgeY = rand() * h;
    ctx.fillStyle = `rgba(240, 232, 218, ${0.12 + rand() * 0.28})`;
    ctx.fillRect(edgeX, edgeY, 2 + rand() * 5, 1 + rand() * 6);
  }

  // Paper fibers & fine grain
  for (let i = 0; i < 2500; i++) {
    const v = rand() > 0.5 ? 245 : 15;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand() * 0.055})`;
    ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates shared polycarbonate hairline scratches roughness & bump maps
 * so tilting the jewel case catches authentic plastic specular streaks
 */
export function createPolycarbonateMaps() {
  const size = 1024;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const rand = seededRandom(42019);

  // Base ultra-smooth glossy polycarbonate (low roughness ~ 0.055)
  rCtx.fillStyle = 'rgb(14, 14, 14)';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  // Subtle edge wear / handling haze around perimeter
  const edgeGrad = rCtx.createRadialGradient(size / 2, size / 2, size * 0.32, size / 2, size / 2, size * 0.68);
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGrad.addColorStop(1, 'rgba(55,55,55,0.45)');
  rCtx.fillStyle = edgeGrad;
  rCtx.fillRect(0, 0, size, size);

  // Fine straight & gently curved hairline scratches
  for (let i = 0; i < 260; i++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const len = 35 + rand() * 240;
    const angle = rand() * Math.PI * 2;
    const x2 = x1 + Math.cos(angle) * len;
    const y2 = y1 + Math.sin(angle) * len;
    const cx = (x1 + x2) * 0.5 + (rand() - 0.5) * 28;
    const cy = (y1 + y2) * 0.5 + (rand() - 0.5) * 28;

    const strength = 0.08 + rand() * 0.24;
    const lw = 0.5 + rand() * 1.15;

    rCtx.strokeStyle = `rgba(205, 205, 205, ${strength})`;
    rCtx.lineWidth = lw;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.quadraticCurveTo(cx, cy, x2, y2);
    rCtx.stroke();

    bCtx.strokeStyle = `rgba(210, 210, 210, ${strength * 0.85})`;
    bCtx.lineWidth = lw;
    bCtx.beginPath();
    bCtx.moveTo(x1, y1);
    bCtx.quadraticCurveTo(cx, cy, x2, y2);
    bCtx.stroke();
  }

  // Tiny micro-scuff specks
  for (let i = 0; i < 700; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 0.6 + rand() * 1.6;
    const a = 0.06 + rand() * 0.14;
    rCtx.fillStyle = `rgba(180, 180, 180, ${a})`;
    rCtx.fillRect(x, y, s, s);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  return { roughnessMap, bumpMap };
}

/**
 * Helper to wrap CJK & Latin text cleanly onto multiple lines on a 2D canvas
 */
function wrapEditorialText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Generates the vintage printed Monthly Memory Booklet Card tucked inside
 * the left jewel-case lid (visible smoothly when the case opens 180°!)
 */
export function createBookletCardTexture(album) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rand = seededRandom(hashString(album.id + '-booklet'));

  // Warm archival cotton paper base
  const paperGrad = ctx.createLinearGradient(0, 0, size, size);
  paperGrad.addColorStop(0, '#f7f3eb');
  paperGrad.addColorStop(0.55, '#f2ece0');
  paperGrad.addColorStop(1, '#e9e0d0');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, size, size);

  // Delicate paper fiber noise
  for (let i = 0; i < 4200; i++) {
    const v = rand() > 0.5 ? 255 : 40;
    ctx.fillStyle = `rgba(${v},${v - 5},${v - 12},${rand() * 0.04})`;
    ctx.fillRect(rand() * size, rand() * size, 1.8, 1.8);
  }

  // Soft accent corner wash
  const glow = ctx.createRadialGradient(size * 0.88, size * 0.14, 20, size * 0.88, size * 0.14, 380);
  glow.addColorStop(0, `${album.accent}33`);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Subtle double editorial hairline frame
  ctx.strokeStyle = 'rgba(34, 30, 26, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, size - 96, size - 96);

  // Top color accent bar
  ctx.fillStyle = album.accent;
  ctx.fillRect(48, 48, size - 96, 10);

  // Top-left huge month index + label
  ctx.fillStyle = '#1c1a18';
  ctx.font = '800 116px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(album.monthNum || '01', 86, 86);

  ctx.fillStyle = 'rgba(28, 26, 24, 0.45)';
  ctx.font = '700 28px "SF Mono", Menlo, monospace';
  ctx.fillText(`${album.monthShort || 'JAN'} · ${album.year}`, 232, 104);

  ctx.fillStyle = '#1c1a18';
  ctx.font = '600 32px "PingFang SC", "Hiragino Sans GB", sans-serif';
  ctx.fillText(`${album.monthZh || '一月'} · ${album.season || '冬'}季收藏`, 232, 146);

  // Top-right mood tag pill
  if (album.moodTag) {
    const tagText = `# ${album.moodTag}`;
    ctx.font = '600 24px "PingFang SC", sans-serif';
    const tw = ctx.measureText(tagText).width + 44;
    const tx = size - 86 - tw;
    ctx.fillStyle = `${album.accent}22`;
    ctx.beginPath();
    ctx.roundRect(tx, 106, tw, 48, 24);
    ctx.fill();
    ctx.strokeStyle = `${album.accent}88`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#241f1c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, tx + tw / 2, 131);
  }

  // Divider line
  ctx.strokeStyle = 'rgba(28, 26, 24, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(86, 232);
  ctx.lineTo(size - 86, 232);
  ctx.stroke();

  // Track & Artist block
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(28, 26, 24, 0.46)';
  ctx.font = '600 20px "SF Mono", monospace';
  ctx.fillText('MONTHLY ANTHEM / 当月单曲', 86, 266);

  ctx.fillStyle = '#161412';
  ctx.font = '700 44px "Helvetica Neue", "PingFang SC", sans-serif';
  ctx.fillText(album.title, 86, 304);

  ctx.fillStyle = 'rgba(28, 26, 24, 0.62)';
  ctx.font = '500 28px "Helvetica Neue", "PingFang SC", sans-serif';
  ctx.fillText(album.artist, 86, 364);

  // Centerpiece: Memory Quote in refined editorial Chinese serif
  ctx.fillStyle = album.accent;
  ctx.fillRect(86, 456, 6, 188);

  ctx.fillStyle = '#231f1c';
  ctx.font = '500 42px "Songti SC", "STSong", "Noto Serif SC", "PingFang SC", serif';
  const quoteLines = wrapEditorialText(ctx, album.memoryQuote || '“把这一刻的旋律留进唱片盒里。”', size - 210);
  quoteLines.slice(0, 4).forEach((line, i) => {
    ctx.fillText(line, 118, 456 + i * 62);
  });

  // Bottom Stats Card Strip
  ctx.fillStyle = 'rgba(28, 26, 24, 0.045)';
  ctx.beginPath();
  ctx.roundRect(86, 730, size - 172, 126, 16);
  ctx.fill();

  // Left stat: Play Count
  ctx.fillStyle = 'rgba(28, 26, 24, 0.48)';
  ctx.font = '600 20px "PingFang SC", sans-serif';
  ctx.fillText('单曲循环', 120, 756);

  ctx.fillStyle = '#181614';
  ctx.font = '800 44px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(`${album.playCount || 48}`, 120, 790);
  const countW = ctx.measureText(`${album.playCount || 48}`).width;
  ctx.font = '500 22px "PingFang SC", sans-serif';
  ctx.fillStyle = 'rgba(28, 26, 24, 0.6)';
  ctx.fillText(' 遍', 122 + countW, 810);

  // Vertical divider inside stats strip
  ctx.strokeStyle = 'rgba(28, 26, 24, 0.12)';
  ctx.beginPath();
  ctx.moveTo(size * 0.48, 754);
  ctx.lineTo(size * 0.48, 834);
  ctx.stroke();

  // Right stat: Peak Listening Hour
  ctx.fillStyle = 'rgba(28, 26, 24, 0.48)';
  ctx.font = '600 20px "PingFang SC", sans-serif';
  ctx.fillText('最常听的时刻', size * 0.53, 756);

  ctx.fillStyle = '#181614';
  ctx.font = '700 34px "PingFang SC", "SF Mono", sans-serif';
  ctx.fillText(album.peakHour || '深夜 01:00', size * 0.53, 796);

  // Bottom footer barcode + archive label
  ctx.fillStyle = 'rgba(28, 26, 24, 0.4)';
  ctx.font = '600 18px "SF Mono", monospace';
  ctx.fillText(`2026 ANNUAL MUSIC ARCHIVE · SIDE A`, 86, 904);

  // Decorative mini barcode on bottom-right
  let bx = size - 255;
  for (let b = 0; b < 26; b++) {
    const bw = b % 3 === 0 ? 4 : 2;
    ctx.fillStyle = 'rgba(28, 26, 24, 0.45)';
    ctx.fillRect(bx, 894, bw, 34);
    bx += bw + (b % 2 === 0 ? 3 : 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
