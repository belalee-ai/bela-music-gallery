import * as THREE from 'three';
import { DISC_R } from './jewelCase.js';

const BANDS = 56;
const clamp = THREE.MathUtils.clamp;

// An eighth note and a beamed pair cut from the same sheet of brass. Geometry
// keeps the small silhouettes legible without relying on a music font.
function noteShape(pair) {
  const path = new THREE.Shape();
  if (pair) {
    path.moveTo(-.15, -.29);
    path.bezierCurveTo(-.15, -.51, -.59, -.58, -.59, -.4);
    path.bezierCurveTo(-.59, -.25, -.36, -.2, -.24, -.25);
    path.lineTo(-.24, .36);
    path.lineTo(.48, .5);
    path.lineTo(.48, -.15);
    path.bezierCurveTo(.48, -.37, .04, -.44, .04, -.26);
    path.bezierCurveTo(.04, -.11, .27, -.06, .39, -.11);
    path.lineTo(.39, .29);
    path.lineTo(-.15, .18);
  } else {
    path.moveTo(.1, -.26);
    path.bezierCurveTo(.1, -.51, -.41, -.61, -.41, -.38);
    path.bezierCurveTo(-.41, -.22, -.15, -.15, 0, -.2);
    path.lineTo(0, .49);
    path.lineTo(.1, .49);
    path.bezierCurveTo(.13, .34, .49, .3, .33, -.01);
    path.bezierCurveTo(.3, -.07, .26, -.06, .27, 0);
    path.bezierCurveTo(.31, .15, .17, .19, .1, .22);
  }
  path.closePath();
  return new THREE.ExtrudeGeometry(path, {
    depth: .061, bevelSize: .019, bevelThickness: .018, bevelSegments: 2, curveSegments: 10,
  });
}

export function createRecordRhythm() {
  const group = new THREE.Group();
  group.name = 'record-rhythm';
  const types = [noteShape(false), noteShape(true)];
  const notes = Array.from({ length: 3 }, () => {
    const mesh = new THREE.Mesh(types[0], new THREE.MeshStandardMaterial({
      color: '#f5cf84', metalness: .68, roughness: .24, emissive: '#4d310e',
      transparent: true, depthWrite: false,
    }));
    mesh.raycast = () => {};
    mesh.renderOrder = 4;
    group.add(mesh);
    return { mesh, start: -2 };
  });
  // Two mirrored banks of ticks, with a dark edge behind each highlight.
  // All of the ticks and their shadows take one draw call.
  const ticks = new THREE.InstancedMesh(new THREE.PlaneGeometry(),
    new THREE.MeshBasicMaterial(), BANDS * 4);
  ticks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ticks.frustumCulled = false;
  ticks.raycast = () => {};
  group.add(ticks);
  const angles = Array.from({ length: BANDS * 2 }, (_, i) => {
    const angle = (i + .5) * Math.PI / BANDS;
    return { x: Math.cos(angle), y: Math.sin(angle), angle };
  });
  const mark = new THREE.Object3D();
  const bronze = new THREE.Color('#695035');
  const gold = new THREE.Color('#e9c48a');
  const pearl = new THREE.Color('#fff7dc').multiplyScalar(1.7);
  const tint = new THREE.Color();
  const previous = new Float32Array(BANDS);
  const levels = new Float32Array(BANDS);
  let lastTime, request, edges, next = 0, lastNote = -2, average = .02;

  function drawMeter() {
    for (let i = 0; i < angles.length; i++) {
      const { x, y, angle } = angles[i];
      const value = levels[i < BANDS ? i : angles.length - i - 1];
      const length = .006 + value * .047;
      const radius = DISC_R + .006 + length / 2;
      mark.rotation.z = angle - Math.PI / 2;
      mark.position.set(x * radius, y * radius, .012);
      mark.scale.set(.008, length + .003, 1);
      mark.updateMatrix();
      ticks.setMatrixAt(i * 2, mark.matrix);
      ticks.setColorAt(i * 2, bronze);
      mark.position.z += .0015;
      mark.scale.set(.0048, length, 1);
      mark.updateMatrix();
      ticks.setMatrixAt(i * 2 + 1, mark.matrix);
      ticks.setColorAt(i * 2 + 1, tint.lerpColors(gold, pearl, value));
    }
    ticks.instanceMatrix.needsUpdate = true;
    ticks.instanceColor.needsUpdate = true;
  }

  function hide() {
    if (!group.parent) return;
    group.removeFromParent();
    lastTime = undefined;
  }

  function update(cd, audio, time, compact) {
    if (!audio.isAdvancing || audio.currentAlbum !== cd.album || audio.ctx?.state !== 'running' ||
        audio.activeTrack?.audioEl.seeking || cd.bookletMat.opacity < .45 ||
        Math.cos(cd.currentRot.x) * Math.cos(cd.currentRot.y) < .16) return hide();
    if (group.parent !== cd.bodyGroup) {
      cd.bodyGroup.add(group);
      lastTime = undefined;
    }
    group.position.copy(cd.discSpinGroup.position);
    group.rotation.z = -cd.portraitAngle;

    // Share the post-mix spectrum with the player's EQ. Narrow intervals at
    // low frequencies preserve the separate kick and bass attacks.
    if (!edges) {
      const high = audio.bandEdges.at(-1);
      edges = Array.from({ length: BANDS + 1 }, (_, i) =>
        1 + i + Math.round((high - 1 - BANDS) * (i / BANDS) ** 2.6));
    }
    const reset = request !== audio.requestId || lastTime == null || time < lastTime || time - lastTime > .4;
    if (reset) {
      request = audio.requestId;
      average = .02;
      lastNote = -2;
      for (const note of notes) note.start = -2;
      levels.fill(0);
    }
    if (!reset && time === lastTime) return;
    const dt = reset ? .02 : time - lastTime;
    lastTime = time;
    let flux = 0, peak = 0, attack = 0, strongest = 0;
    for (let i = 0; i < BANDS; i++) {
      let sum = 0;
      for (let j = edges[i]; j < edges[i + 1]; j++) sum += audio.freqData[j];
      const value = sum / (edges[i + 1] - edges[i]) / 255;
      const delta = reset ? 0 : Math.max(0, value - previous[i]);
      previous[i] = value;
      flux += delta * (.64 / BANDS + (i < 5 ? .36 / 5 : 0));
      if (delta > attack) { attack = delta; strongest = i; }
      const energy = Math.max(0, value - .12) * (1.14 + i / BANDS);
      const target = Math.min(1, energy * energy + delta * 2.45);
      levels[i] = THREE.MathUtils.damp(levels[i], target, target > levels[i] ? 46 : 8.6, dt);
      peak = Math.max(peak, levels[i]);
    }
    // Only positive spectral changes above a moving noise floor launch a
    // note. Playhead time drives its entire flight, including seek/reset.
    const threshold = average * 1.32 + .014;
    average = THREE.MathUtils.damp(average, flux, 2.1, dt);
    group.visible = peak > .024;
    if (!group.visible) {
      for (const note of notes) note.start = -2;
      return;
    }
    drawMeter();
    if (flux > threshold && time - lastNote >= .37 && peak > .15) {
      const note = notes[next];
      next = (next + 1) % notes.length;
      lastNote = note.start = time;
      note.power = clamp(flux / threshold - .7, 0, 1);
      note.angle = .49 + .45 * strongest / BANDS;
      note.mesh.geometry = types[strongest < 12 ? 0 : 1];
    }
    for (const note of notes) {
      const { mesh, start, angle, power } = note;
      const t = (time - start) / 1.08;
      mesh.visible = t >= 0 && t < 1;
      if (!mesh.visible) continue;
      const arc = Math.sin(t * Math.PI);
      const rise = t * (1.45 - .45 * t);
      const gain = THREE.MathUtils.smoothstep(t, 0, .13) * (1 - THREE.MathUtils.smoothstep(t, .58, 1));
      mesh.position.set(.643 * Math.cos(angle) + (compact ? -.04 : .12) * t + .041 * arc,
        .643 * Math.sin(angle) + (compact ? .18 : .34) * rise, .034 + .115 * arc);
      mesh.rotation.set(.22 * arc, -.45 + .89 * t, .24 - angle * .55 + .24 * arc);
      mesh.material.opacity = gain;
      mesh.scale.setScalar((.079 + power * .029) * (.57 + .43 * gain));
    }
  }
  return { update, hide };
}
