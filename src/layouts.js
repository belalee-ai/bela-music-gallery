import * as THREE from 'three';

export const LAYOUT_NAMES = ['skewed', 'wave', 'shelf', 'arc'];

/**
 * Computes target position, rotation, and scale for CD index `i`
 * in one of the four signature layouts (Skewed, Wave, Shelf, Arc).
 */
export function computeLayoutTransform(layout, index, count, scrollOffset, hoverAmount, time, playCount = 60) {
  const pos = new THREE.Vector3();
  const rot = new THREE.Euler(0, 0, 0, 'YXZ');
  let scale = 1.0;

  // Signed distance from currently focused scroll position
  const u = index - scrollOffset;
  const playBoost = Math.max(-0.08, Math.min(0.14, (playCount - 65) * 0.0028));

  switch (layout) {
    case 'skewed': {
      // Grounded diagonal gallery lineup standing cleanly on the 3D display console plinth!
      // Bottom of scale-1.0 CD (CASE_H/2 = 0.625) sits right at PLINTH_TOP_Y (-0.78) when y = -0.15
      pos.x = u * 0.78 + 0.12;
      pos.y = -0.145 + Math.max(0, u) * 0.015;
      pos.z = -u * 0.56 + 0.24;

      rot.x = 0.03;
      rot.y = -0.48;
      rot.z = 0.0;

      // Physically lifts UP out of the display groove when hovered!
      pos.y += hoverAmount * 0.24;
      pos.z += hoverAmount * 0.26;
      rot.y += hoverAmount * 0.16;
      scale = 1.0 + hoverAmount * 0.04;
      break;
    }

    case 'wave': {
      // Sweeping diagonal cascade ribbon (top-left -> bottom-right)
      // Heavily looped months emerge subtly prouder along the wave!
      const wavePhase = u * 0.55;
      pos.x = u * 0.44 - playBoost * 0.45;
      pos.y = -u * 0.48 + Math.sin(wavePhase + time * 0.45) * 0.04 + playBoost * 0.25;
      pos.z = Math.cos(wavePhase * 0.75) * 0.35 - Math.abs(u) * 0.24 + playBoost * 0.65;

      rot.x = -0.26;
      rot.y = 0.28 + Math.sin(wavePhase) * 0.08;
      rot.z = -0.42;

      // Signature Wave hover: slide the hovered jewel case cleanly out to the upper-left!
      pos.x -= hoverAmount * 0.52;
      pos.y += hoverAmount * 0.28;
      pos.z += hoverAmount * 0.48;
      rot.y -= hoverAmount * 0.14;
      scale = 0.96 + hoverAmount * 0.05;
      break;
    }

    case 'shelf': {
      // Upright record-store shelf standing squarely in the physical 3D console groove
      const spreadX = u * 0.66 + Math.sign(u) * Math.min(Math.abs(u), 1) * 0.14;
      pos.x = spreadX;
      pos.y = -0.105;
      pos.z = -Math.abs(u) * 0.16 + 0.34;

      // Center CD stands dead-on showing its vertical spine; flanking CDs fan subtly
      const fanAngle = Math.tanh(u * 0.62) * 0.52;
      rot.x = 0.0;
      rot.y = Math.PI * 0.5 + fanAngle;
      rot.z = 0.0;

      // Hover slides the album cleanly up & forward off the rail
      pos.z += hoverAmount * 0.44;
      pos.y += hoverAmount * 0.14;
      rot.y -= Math.sign(u || 1) * hoverAmount * 0.12;
      scale = 1.08 - Math.min(Math.abs(u), 3.5) * 0.025 + hoverAmount * 0.04;
      break;
    }

    case 'arc':
    default: {
      // Wide curved panoramic showcase arc anchored cleanly above the wooden tabletop
      const angle = u * 0.35;
      const radius = 4.5;
      pos.x = Math.sin(angle) * radius;
      pos.y = -0.125;
      pos.z = (Math.cos(angle) - 1.0) * radius + 0.42;

      rot.x = -0.04;
      rot.y = -angle * 0.92;
      rot.z = -0.03 * Math.sin(angle);

      pos.y += hoverAmount * 0.2;
      pos.z += hoverAmount * 0.34;
      scale = 1.06 - Math.min(Math.abs(u), 2.5) * 0.035 + hoverAmount * 0.05;
      break;
    }
  }

  return { pos, rot, scale };
}
