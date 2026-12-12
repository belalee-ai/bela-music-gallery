import * as THREE from 'three';
import { TABLE_Y, PLINTH_TOP_Y } from './studioEnv.js';

export const LAYOUT_NAMES = ['skewed', 'wave', 'shelf', 'arc'];

// Half height of a jewel case at scale 1.0 (CASE_H = 1.25)
const HALF_H = 0.625;

/**
 * Computes target position, rotation, and scale for CD index `i`.
 * Grounded layouts (skewed / shelf / arc) rest physically on the tabletop or display rail,
 * so their bottom edge always touches a real surface. Wave intentionally floats above the table.
 */
export function computeLayoutTransform(layout, index, count, scrollOffset, hoverAmount, time, playCount = 60) {
  const pos = new THREE.Vector3();
  const rot = new THREE.Euler(0, 0, 0, 'YXZ');
  let scale = 1.0;

  const u = index - scrollOffset;
  const playBoost = Math.max(-0.08, Math.min(0.14, (playCount - 65) * 0.0028));

  switch (layout) {
    case 'skewed': {
      // Non-linear Golden-Ratio focus curve: generous breathing room around the focal CD (u ≈ 0),
      // compressing distant cases gracefully into architectural perspective depth
      const focus = Math.exp(-u * u * 1.9);
      scale = 1.0 + focus * 0.16 + hoverAmount * 0.04;
      const focusX = u * 0.64 + Math.tanh(u * 1.35) * 0.78;
      const focusZ = -(u * 0.56 + Math.tanh(u * 0.72) * 0.14) + 0.34;
      pos.x = focusX - 0.04;
      pos.z = focusZ;
      pos.y = TABLE_Y + HALF_H * scale;

      rot.x = 0.0;
      rot.y = -0.58 + Math.tanh(u * 0.45) * 0.06 + focus * 0.29;
      rot.z = 0.0;

      // Lifted straight up off the table when hovered
      pos.y += hoverAmount * 0.26;
      pos.z += hoverAmount * 0.22;
      rot.y += hoverAmount * 0.2;
      break;
    }

    case 'wave': {
      const wavePhase = u * 0.55;
      // Curve the floating ribbon back up before the lower corners hit the desk.
      pos.x = u * 0.68 - playBoost * 0.45;
      pos.y = 0.64 - Math.sin(wavePhase) * 0.58 + Math.sin(wavePhase + time * 0.45) * 0.04 + playBoost * 0.25;
      pos.z = Math.cos(wavePhase * 0.75) * 0.35 - Math.abs(u) * 0.24 + playBoost * 0.65;

      rot.x = -0.26;
      rot.y = 0.28 + Math.sin(wavePhase) * 0.08;
      rot.z = -0.42 * Math.cos(wavePhase);

      pos.x -= hoverAmount * 0.52;
      pos.y += hoverAmount * 0.28;
      pos.z += hoverAmount * 0.48;
      rot.y -= hoverAmount * 0.14;
      scale = 0.96 + hoverAmount * 0.05;
      break;
    }

    case 'shelf': {
      // Turn the selected sleeve face-out. Neighbours fan towards the viewer
      // on both sides, leaving space for the width of the open display slot.
      const focus = Math.exp(-u * u * 1.9);
      scale = 0.99 + focus * 0.12 + hoverAmount * 0.04;
      pos.x = u * 0.43 + Math.tanh(u * 1.85) * 0.98;
      pos.z = 0.25 + focus * 0.32;
      pos.y = PLINTH_TOP_Y + HALF_H * scale;

      rot.y = -Math.tanh(u * 1.38) * (1.31 - hoverAmount * 0.32);
      pos.z += hoverAmount * 0.44;
      pos.y += hoverAmount * 0.16;
      break;
    }

    case 'arc':
    default: {
      // Curved panoramic arc standing on the tabletop
      scale = 1.04 - Math.min(Math.abs(u), 2.5) * 0.03 + hoverAmount * 0.05;
      const angle = u * 0.34;
      const radius = 4.4;
      pos.x = Math.sin(angle) * radius;
      pos.z = (Math.cos(angle) - 1.0) * radius + 0.4;
      pos.y = TABLE_Y + HALF_H * scale;

      rot.x = 0.0;
      rot.y = -angle * 0.92;
      rot.z = 0.0;

      pos.y += hoverAmount * 0.22;
      pos.z += hoverAmount * 0.34;
      break;
    }
  }

  return { pos, rot, scale };
}
