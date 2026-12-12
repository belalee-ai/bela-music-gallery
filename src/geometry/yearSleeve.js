import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// A printed slipcase in the same light as the discs. Build it on the first tour.
export function createYearSleeve() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1024;
  const ctx = sheet.getContext('2d');
  const ink = '#1d1e1c';
  const vermilion = '#ce4926';
  const stock = '#f5efdf';
  ctx.fillStyle = stock;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = vermilion;
  ctx.fillRect(0, 0, 23, 1024);
  ctx.fillStyle = ink;
  ctx.font = '600 29px Menlo, monospace';
  ctx.fillText('BELA  /  RECORDS', 92, 96);
  ctx.textAlign = 'right';
  ctx.fillText('12 DISCS', 962, 96);
  ctx.textAlign = 'left';
  ctx.fillRect(92, 130, 870, 2);
  ctx.font = '400 368px Georgia, serif';
  ctx.fillText('2026', 78, 422, 894);
  ctx.font = '600 55px "Songti SC", "Noto Serif CJK SC", serif';
  ctx.fillText('年度唱片集', 92, 541);
  ctx.fillStyle = vermilion;
  ctx.fillRect(96, 592, 64, 9);
  ctx.fillStyle = ink;
  ctx.font = '400 27px Menlo, monospace';
  ctx.fillText('JAN  —  DEC', 96, 954);

  // The same cropped record mark as on the gallery masthead.
  ctx.translate(910, 882);
  function circle(radius, fill) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  circle(414, ink);
  ctx.strokeStyle = '#f5efdf62';
  ctx.lineWidth = 1.6;
  for (let r = 166; r < 404; r += 9) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.stroke();
  }
  circle(134, vermilion);
  circle(27, stock);
  ctx.resetTransform();
  const crease = ctx.createLinearGradient(23, 0, 56, 0);
  crease.addColorStop(0, '#37271955');
  crease.addColorStop(0.54, '#ffffff50');
  crease.addColorStop(0.76, '#40332240');
  crease.addColorStop(1, '#ffffff00');
  ctx.fillStyle = crease;
  ctx.fillRect(23, 0, 33, 1024);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const board = new THREE.MeshStandardMaterial({ color: '#e8dfc9', roughness: 0.82 });
  const spine = new THREE.MeshStandardMaterial({ color: vermilion, roughness: 0.7 });
  const front = new THREE.MeshStandardMaterial({ map, roughness: 0.78 });
  const sleeve = new THREE.Mesh(
    new RoundedBoxGeometry(1.54, 1.54, 0.17, 2, 0.012),
    [board, spine, board, board, front, board],
  );
  sleeve.castShadow = sleeve.receiveShadow = true;
  return sleeve;
}
