import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CASE_W, CASE_H, CASE_D, createCdCase } from './jewelCase.js';

// The proof is shot under a large strip light. Its reflection ends at the
// acrylic lip and is occluded by the paper, including the raised pull tab.
function lidReflection() {
  const pane = document.createElement('canvas');
  pane.width = pane.height = 512;
  const pen = pane.getContext('2d');
  const window = pen.createLinearGradient(0, 0, 420, 245);
  for (const [p, a] of [[0, .18], [.23, .08], [.25, 0], [.26, 0], [.267, .12],
    [.44, .035], [.446, 0], [.91, 0], [.95, .04], [1, .01]]) {
    window.addColorStop(p, 'rgba(255,255,255,' + a + ')');
  }
  pen.fillStyle = window;
  pen.fillRect(0, 0, 512, 512);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.253, 1.204),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pane), transparent: true, depthWrite: false }));
  face.position.set(.06, 0, .048);
  face.renderOrder = 2;
  return face;
}

// The other cases only show their edges. Share the moulds and use a solid
// insert so the clear acrylic never reveals a second disc through the first.
function stackBehind(cd, { materials: M, geometries: G, model }, scene, camera) {
  const stack = new THREE.Group();
  const shell = new THREE.Group();
  const core = new THREE.Mesh(
    new RoundedBoxGeometry(CASE_W - .038, CASE_H - .037, .066, 2, .009),
    new THREE.MeshStandardMaterial({ color: '#373536', roughness: .58 })
  );
  const lid = new THREE.Mesh(model?.Lid_rim || G.lidRimGeom, M.heroPlasticRimMat);
  lid.position.copy(cd.lidPivot.position);
  if (!model) lid.position.x += G.lidW / 2;
  const base = new THREE.Mesh(model?.Base_rim || G.baseOuterRimGeom, M.heroPlasticRimMat);
  if (!model) base.position.z = -.05;
  shell.add(core, lid, base);
  if (model) shell.add(new THREE.Mesh(model.Spine_cover, M.plasticRimMat));
  const insert = new THREE.Mesh(G.baseBackPaneGeom, new THREE.MeshStandardMaterial({ roughness: .9 }));
  insert.position.z = -.048;
  cd.root.add(insert, lidReflection());
  stack.add(cd.root);
  scene.add(stack);
  stack.rotation.set(-.36, -.112, -.017, 'ZXY');
  return (count, room) => {
    insert.visible = count > 1;
    insert.material.color.set(room === 'midnight-bar' ? '#28282c' :
      room === 'gallery-mist' ? '#96a0a9' : '#c2af92');
    while (stack.children.length < count) stack.add(shell.clone());
    const depth = (count - 1) * (CASE_D + .004);
    stack.children.forEach((layer, i) => {
      layer.visible = i < count;
      layer.position.z = depth * .5 - i * (CASE_D + .004);
      layer.rotation.z = i === 0 ? 0 : -.025 + .012 * Math.cos(i * 2.4);
    });
    camera.zoom = 1 / (1 + depth * .16);
    camera.updateProjectionMatrix();
  };
}

// Photograph the actual sealed case with the gallery renderer. No extra WebGL
// context or second animation loop is needed to keep the gift proof visible.
export function createPackageRenderer(renderer, resources) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-.785, .785, .746, -.746, .1, 10);
  camera.position.z = 5;
  const key = new THREE.DirectionalLight('#fffaf2', 2.75);
  key.position.set(-3.2, 4.7, 4);
  const rim = new THREE.DirectionalLight('#f6f8ff', 1.2);
  rim.position.set(4, 1, 1);
  scene.add(key, rim, new THREE.HemisphereLight(0xfffdfa, 0xe6def2, .91));
  const album = {
    id: 'parcel', monthNum: '01', monthShort: 'NO.01', year: '', moodTag: '',
    spineBg: '#ece3d1', spineFg: '#251e1a', accent: '#792c32',
  };
  let cd, arrange, previous, previousLabel, previousRoom, latest;

  async function photograph(canvas) {
    const { width, height } = canvas;
    const target = new THREE.WebGLRenderTarget(width, height, {
      colorSpace: THREE.SRGBColorSpace, samples: 4,
    });
    const pixels = new Uint8Array(width * height * 4);
    const oldTarget = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    try {
      let read;
      try {
        renderer.setRenderTarget(target);
        renderer.setClearAlpha(0);
        renderer.render(scene, camera);
        read = renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels);
      } finally {
        // Return control to the gallery before waiting for the GPU.
        renderer.setClearAlpha(alpha);
        renderer.setRenderTarget(oldTarget);
      }
      await read;
    } finally {
      target.dispose();
    }
    // WebGL readback starts at the bottom and contains premultiplied edges.
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    const stride = width * 4;
    for (let y = 0; y < height; y++) {
      const row = pixels.subarray(y * stride, (y + 1) * stride);
      for (let i = 0; i < stride; i += 4) {
        const a = row[i + 3];
        if (!a || a === 255) continue;
        for (let j = i; j < i + 3; j++) row[j] = Math.min(255, Math.round(row[j] * 255 / a));
      }
      image.data.set(row, (height - y - 1) * stride);
    }
    return image;
  }

  return (canvas, disc, photo, label, lock, count, room) => {
    const key = JSON.stringify([disc.title, disc.artist, disc.coverUrl, disc.coverFrame,
      disc.coverStyle, disc.handwriting, !!disc.sealText.trim(), lock.dateLabel, count, disc.isReply]);
    if (key !== previous) {
      const blind = !!disc.sealText.trim() || lock.locked;
      const number = String(disc.isReply ? count : 1).padStart(2, '0');
      Object.assign(album, {
        title: disc.title, artist: disc.artist, catalog: count > 1 ? 'DISC ' + number : 'SINGLE · 01',
        monthNum: number, monthShort: disc.isReply ? 'REPLY' : 'NO.01',
        style: 'gift-' + disc.coverStyle, coverFrame: disc.coverFrame, handwriting: disc.handwriting,
      });
      if (!cd) {
        cd = createCdCase(album, 0, resources, { image: photo, cover: disc.coverUrl });
        cd.setHeroOptics(true);
        arrange = stackBehind(cd, resources, scene, camera);
      } else {
        cd.setCustomCoverImage(photo, disc.coverUrl);
        cd.refreshMetadataTextures();
      }
      cd.attachSeal(label, lock, blind);
      previous = key;
    } else if (previousLabel !== label) {
      cd.seal.print(label, lock);
    } else if (room === previousRoom) return latest;
    arrange(count, room);
    previousRoom = room;
    previousLabel = label;
    latest = photograph(canvas);
    latest.catch(() => { if (previous === key) previous = null; });
    return latest;
  };
}
