import * as THREE from 'three';
import { createBlindSleeveTexture, createSealPrint } from '../materials/cdTextures.js';

const R = 0.011;
const CORNER = Math.PI * R / 2;
const NX = 192;
const NY = 14;
const ease = THREE.MathUtils.smoothstep;

// A narrow paper band wraps the lid seam and sticks to the rear panel.
// Geometry lives in closed-case coordinates, independent of the lid hinge.
export function createPaperSeal(body, { width, front, back, number, conceal }) {
  const group = new THREE.Group();
  group.name = 'paper-seal';
  body.add(group);
  const right = width / 2 + 0.004;
  // A blind insert leaves more room for a message and unlock date. Keep
  // the address-only strip low enough to clear the printed album title.
  const run = conceal ? .99 : .836;
  const height = conceal ? .225 : .161;
  const length = run * 1536 / 1200;
  const gripEnd = run * 232 / 1200;
  const start = right - R - run;
  const center = conceal ? -.433 : -.506;
  const side = front - back - 2 * R;
  const geometry = new THREE.PlaneGeometry(length, height, NX, NY);
  const shades = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
  geometry.setAttribute('color', shades);
  const paper = new THREE.MeshStandardMaterial({
    roughness: 0.91, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true,
  });
  // Bare kraft adhesive on the reverse. The coloured pull tab is dyed through.
  paper.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
       if (!gl_FrontFacing) {
         float x = vMapUv.x;
         float grip = (1.-smoothstep(.018,.034,abs(x-.04))) * (.5+.5*sin(1200.*x));
         vec3 kraft = vec3(.62,.465,.295) * (.93 + .08 * diffuseColor.r);
         vec3 pull = vec3(.82,.66,.38) * (1. - .31 * grip);
         diffuseColor.rgb = mix(pull, kraft, smoothstep(.148,.152,x));
       }`);
  };
  const strip = new THREE.Mesh(geometry, paper);
  strip.frustumCulled = false;
  group.add(strip);

  // A close contact shadow on the plastic, with a softer penumbra at the tab.
  const s = document.createElement('canvas');
  s.width = 640;
  s.height = 192;
  const ctx = s.getContext('2d');
  for (const [blur, opacity, x, y] of [[12, .38, 14, 12], [3, .58, 18, 5]]) {
    ctx.save();
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 800;
    ctx.shadowColor = 'rgba(26,16,9,' + opacity + ')';
    ctx.beginPath();
    ctx.roundRect(x - 800, 26 + y, 648, 130, [42, 0, 0, 42]);
    ctx.fill();
    ctx.restore();
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, height * 192 / 130),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(s), transparent: true, depthWrite: false }));
  shadow.renderOrder = 3;
  group.add(shadow);
  // Broader, softer occlusion follows the lifted fold across the insert.
  const falloff = document.createElement('canvas');
  falloff.width = falloff.height = 128;
  const pen = falloff.getContext('2d');
  const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(20,10,1,.76)');
  fade.addColorStop(.52, 'rgba(20,10,1,.35)');
  fade.addColorStop(1, 'rgba(20,10,1,0)');
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  const rollShadow = new THREE.Mesh(new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(falloff), transparent: true, depthWrite: false }));
  rollShadow.renderOrder = 4;
  group.add(rollShadow);
  let sleeve;
  if (conceal) {
    sleeve = new THREE.Mesh(new THREE.PlaneGeometry(1.242, 1.207),
      new THREE.MeshStandardMaterial({ map: createBlindSleeveTexture(number), roughness: .95 }));
    sleeve.position.set(.06, 0, .032);
    group.add(sleeve);
  }

  function print(message, lock) {
    const image = createSealPrint(message, lock?.dateLabel);
    if (paper.map) {
      paper.map.image = image;
      paper.map.needsUpdate = true;
    } else {
      paper.map = new THREE.CanvasTexture(image);
      paper.map.colorSpace = THREE.SRGBColorSpace;
      paper.map.anisotropy = 8;
    }
  }

  function peel(p) {
    const release = ease(p, .81, 1);
    const cut = run * Math.min(1, p / .91);
    const radius = .046 + .037 * Math.sin(p * Math.PI);
    const angle = 2.45 - .35 * release;
    const pos = geometry.attributes.position;
    const curled = ease(p, 0, .19);
    const wave = Math.sin(p * Math.PI);
    // Parametrise by paper length. The glued part stays fixed. The loose
    // end follows a circular bend and then its tangent, without stretching.
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const distance = length * u;
      const edge = distance - run;
      const loose = cut - distance;
      let x = distance;
      let z = front;
      if (loose > 0) {
        const theta = Math.min(angle, loose / radius);
        const tail = Math.max(0, loose - theta * radius);
        x = cut - radius * Math.sin(theta) - tail * Math.cos(theta);
        z += radius * (1 - Math.cos(theta)) + tail * Math.sin(theta);
      } else if (edge > 0) {
        if (edge < CORNER) {
          x = run + R * Math.sin(edge / R);
          z -= R * (1 - Math.cos(edge / R));
        } else if (edge < CORNER + side) {
          x = run + R;
          z -= R + edge - CORNER;
        } else {
          const b = edge - CORNER - side;
          const theta = Math.min(Math.PI / 2, b / R);
          x = run + R * Math.cos(theta) - Math.max(0, b - CORNER);
          z = back + R * (1 - Math.sin(theta));
        }
      }
      // Die-cut tab with two registration notches and a slight initial lift.
      const tip = 1 - ease(distance, 0, .154);
      const tab = 1 - ease(distance, gripEnd - .008, gripEnd + .008);
      const nick = 1 - ease(Math.abs(distance - gripEnd), .001, .013);
      const looseFactor = ease(loose, 0, .16);
      const bend = Math.min(angle, Math.max(0, loose / radius));
      const fold = Math.exp(-Math.abs(loose) / .087) * curled;
      const creaseShadow = .27 * Math.exp(-Math.abs(edge + .009) * 125);
      const cast = .37 * Math.exp(-Math.abs(loose + .052) * 5.8) * curled;
      for (let j = 0; j <= NY; j++) {
        const v = 1 - 2 * j / NY;
        const rounding = 1 - Math.sqrt(1 - v * v);
        const bevel = .035 * rounding * (1 - ease(distance, 0, .15));
        const y = v * (height * .5 - tab * .011 - nick * .012);
        const crease = Math.cos(v * 1.7) * .004 + v * .009;
        const idx = j * (NX + 1) + i;
        const shade = 1 - .34 * fold - creaseShadow - cast + .07 * v
          + .16 * Math.sin(bend * 2) * curled + looseFactor * .13 * Math.cos(loose * 10 + v);
        shades.setXYZ(idx, shade, shade, shade);
        pos.setXYZ(idx,
          start + x + bevel * (1 - 1.85 * looseFactor) + release * 1.05 - .022 * v * looseFactor,
          center + y + looseFactor * loose * .29 + release * .21,
          z + tip * (.027 + crease) * (1 - looseFactor) + looseFactor * v * .04 + release * .1
            + .024 * wave * looseFactor * Math.sin(loose * 12 + v));
      }
    }
    pos.needsUpdate = shades.needsUpdate = true;
    rollShadow.visible = p > .001;
    rollShadow.material.opacity = curled * (1 - release);
    rollShadow.scale.set(.34 + cut * .36, .36, 1);
    rollShadow.position.set(start + cut - .012, center - .038, front - .002);
    const room = (right - rollShadow.position.x) * 2;
    rollShadow.scale.x = Math.min(room, rollShadow.scale.x);
    geometry.computeVertexNormals();
    // Raycasting uses the bounds, including after an interrupted peel.
    geometry.computeBoundingSphere();
    shadow.visible = cut < run;
    shadow.scale.x = (run - cut) * 1.031 + .047 * curled;
    shadow.position.set(right - .003 - shadow.scale.x / 2, center, front - .0017);
    group.visible = p < 1;
  }

  function dispose() {
    group.removeFromParent();
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
  }

  function projectedWidth(camera) {
    // Use the actual endpoints of the glued face, even on an angled case.
    const project = x => body.localToWorld(new THREE.Vector3(x, center, front)).project(camera).x;
    return (project(right) - project(start)) / 2;
  }

  peel(0);
  return { strip, sleeve, print, peel, projectedWidth, dispose };
}
