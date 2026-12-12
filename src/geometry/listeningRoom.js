import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// The stage, record furniture and exterior share the gallery camera. Only
// the distant room goes through the lens pass, keeping clear cases razor sharp.
export function createListeningRoom(lowPower) {
  const rooms = new Map();
  const raw = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1),
  });
  const blurred = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false,
  });
  for (const target of [raw, blurred]) {
    target.texture.generateMipmaps = true;
    target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  const uniforms = {
    image: { value: raw.texture },
    depth: { value: raw.depthTexture },
    lens: { value: new THREE.Vector3() },
  };
  // Circular aperture samples distributed in a sunflower spiral. A second,
  // more distant layer of defocus separates the trees / skyline from the room.
  const lens = new FullScreenQuad(new THREE.ShaderMaterial({
    defines: { SAMPLES: lowPower ? 21 : 37 },
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image;
      uniform sampler2D depth;
      uniform vec3 lens;
      void main() {
        float z = texture2D(depth, vUv).r;
        float d = lens.x * lens.y / (lens.y + z * (lens.x - lens.y));
        float farField = smoothstep(8., 24., d);
        vec2 radius = vec2(1. / lens.z, 1.) * mix(.0064, .017, farField);
        float mip = mix(.45, 1.68, farField);
        vec3 sum = vec3(0.);
        vec2 axis = vec2(1., 0.);
        mat2 turn = mat2(-.737369, .67549, -.67549, -.737369);
        for (int i = 0; i < SAMPLES; ++i) {
          float r = sqrt((float(i) + .5) / float(SAMPLES));
          sum += textureLod(image, vUv + radius * axis * r, mip).rgb;
          axis = turn * axis;
        }
        gl_FragColor = vec4(sum / float(SAMPLES), 1.);
      }`,
  }));

  let room;
  let lastAspect = 0;
  const lastPosition = new THREE.Vector3();
  const lastRotation = new THREE.Quaternion();
  function setTheme(id) {
    if (!rooms.has(id)) rooms.set(id, buildRoom(id));
    room = rooms.get(id);
    lastAspect = 0;
  }

  function render(renderer, camera) {
    const aspect = camera.aspect;
    // A stationary camera costs only one background lookup. Sub-pixel motion
    // of the foreground (playing disc, lyrics, cursor) needs no new room pass.
    if (aspect === lastAspect && lastPosition.distanceToSquared(camera.position) < 0.000004
      && 1 - Math.abs(lastRotation.dot(camera.quaternion)) < 0.000000015) return;
    if (aspect !== lastAspect) {
      const h = Math.round((lowPower ? 320 : 480) / Math.max(1, aspect / 1.8));
      const w = Math.max(1, Math.round(h * aspect));
      raw.setSize(w, h);
      blurred.setSize(w, h);
      uniforms.lens.value.set(camera.near, camera.far, aspect);
    }
    // In a narrow view, frame the listening bay instead of empty plaster.
    room.position.x = (room.name === 'midnight-bar' ? 2.65 : -2.86)
      * (1 - THREE.MathUtils.smoothstep(aspect, 0.5, 1.02));
    lastAspect = aspect;
    lastPosition.copy(camera.position);
    lastRotation.copy(camera.quaternion);
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(raw);
    renderer.render(room, camera);
    renderer.setRenderTarget(blurred);
    lens.render(renderer);
    renderer.setRenderTarget(target);
  }
  return { texture: blurred.texture, setTheme, render };
}

// Repeated details (record spines, slats, branches, lights) are batched per
// shape. The whole interior uses a handful of draw calls per camera change.
function buildRoom(theme) {
  const scene = new THREE.Scene();
  scene.name = theme;
  const night = theme === 'midnight-bar';
  const silver = theme === 'gallery-mist';
  let seed = 823;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = (palette) => palette[Math.floor(random() * palette.length)];
  const tint = (color, gain = 1) => new THREE.Color(color).multiplyScalar(gain);
  const batches = new Map();
  const cube = new THREE.BoxGeometry();
  const drum = new THREE.CylinderGeometry(1, 1, 1, 48);
  const orb = new THREE.SphereGeometry(1, 12, 8);
  const leafBlob = new THREE.IcosahedronGeometry(1, 0);
  const lamp = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const lit = new THREE.MeshLambertMaterial();
  // Shadow under the shelving and the pool of lamplight fall across the
  // full installation, including the individual sleeves and cabinet dividers.
  lit.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vRoom;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
       vRoom = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`);
    shader.fragmentShader = 'varying vec3 vRoom;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        float light = .47 + .43 * smoothstep(-1.4, .94, vRoom.y);
        float side = .5 + .5 * sin(.67 * vRoom.x - .42 * vRoom.y + .23 * vRoom.z);
        float corner = smoothstep(-8.4,-6.5,vRoom.z);
        outgoingLight *= light * (.86 + .32 * side) * (.57 + .43 * corner);
        #include <opaque_fragment>`);
  };
  const luminous = new THREE.MeshBasicMaterial();
  const obj = new THREE.Object3D();
  function put(geometry, x, y, z, w, h, d, color, rot = [0, 0, 0], material = lit) {
    if (!batches.has(geometry)) batches.set(geometry, new Map());
    const group = batches.get(geometry);
    if (!group.has(material)) group.set(material, []);
    obj.position.set(x, y, z);
    obj.rotation.set(...rot);
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    group.get(material).push([obj.matrix.clone(), tint(color)]);
  }
  const box = (...args) => put(cube, ...args);
  const round = (...args) => put(drum, ...args);
  const face = (x, y, z, radius, depth, color, material) =>
    put(drum, x, y, z, radius, depth, radius, color, [Math.PI / 2, 0, 0], material);

  function glow(x, y, z, color, intensity, distance) {
    const light = new THREE.PointLight(color, intensity, distance);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const sky = night ? '#172445' : silver ? '#e3f3ff' : '#fffff1';
  scene.background = tint(sky, night ? 0.68 : 1.9);
  scene.add(new THREE.HemisphereLight(sky, night ? '#ac5e31' : '#e5cbb3', night ? 1.9 : 1.68));
  const windowLight = new THREE.DirectionalLight(night ? '#729ddc' : silver ? '#eef9ff' : '#fff0cf',
    night ? 1.02 : 2.1);
  windowLight.position.set(-6, 4, 2);
  scene.add(windowLight);

  const wood = night ? '#5c3828' : '#77533d';
  const edge = night ? '#895039' : '#a1815f';
  const brass = night ? '#c08a51' : '#c0a06a';

  // Flat files of LPs. The spines sit at different depths and lean in groups.
  function records(left, right, y, z, height) {
    const sleeves = ['#ead7b2', '#a75b36', '#50352a', '#292524', '#d0bc98',
      '#918879', '#a6a697', '#514d46', '#38504f', '#605955', '#ddcab7'];
    let x = left + 0.05;
    while (x < right - 0.04) {
      const lean = random() < 0.22 ? 0.08 + 0.18 * random() : 0;
      x += height * lean;
      const count = 4 + random() * 10;
      for (let i = 0; i < count && x < right - 0.04; i++) {
        const w = 0.024 + random() ** 2 * 0.075;
        const h = height * (0.92 + random() * 0.08);
        const front = z - random() * 0.085;
        box(x - h * lean * 0.5, y + h / 2, front - 0.3, w, h, 0.6,
          tint(pick(sleeves), 0.58 + random() * 0.44), [0, 0, -lean]);
        x += w + 0.009;
      }
      x += random() * 0.08;
    }
  }

  function cabinet(x, bottom, z, width, rows) {
    const height = rows * 1.6;
    box(x, bottom + height / 2, z - 0.88, width, height, 0.12, '#37241c');
    for (const side of [-1, 1]) {
      box(x + side * width / 2, bottom + height / 2, z - 0.37, 0.105, height, 1.18, wood);
    }
    for (let i = 0; i <= rows; i++) {
      const y = bottom + i * 1.6;
      box(x, y, z - 0.36, width, 0.115, 1.18, wood);
      box(x, y + 0.04, z + 0.242, width, 0.021, 0.018, edge);
      if (i < rows) records(x - width / 2 + 0.08, x + width / 2 - 0.05, y + 0.055, z, 1.32);
      if (night && i > 0) {
        box(x, y - 0.07, z + 0.025, width - 0.1, 0.027, 0.03,
          tint('#ffad54', 1.26), undefined, luminous);
      }
    }
  }

  function consoleUnit(x, y, z, width) {
    box(x, y - 0.066, z, width, 0.132, 1.68, edge);
    box(x, y - 0.87, z - 0.35, width, 1.48, 0.44, '#241c16');
    const left = x - width * 0.5;
    for (let i = 0; i <= 3; i++) {
      const start = left + width * i / 3;
      box(start, y - 0.87, z, 0.106, 1.48, 1.62, wood);
      if (i < 3) records(start + 0.12, start + width / 3 - 0.1, y - 1.565, z + 0.63, 1.36);
    }
  }

  function branches(x, y, z) {
    const glaze = '#ab9271';
    round(x, y + 0.18, z, 0.163, 0.34, 0.163, glaze);
    put(orb, x, y + 0.27, z, 0.18, 0.21, 0.18, glaze);
    round(x, y + 0.47, z, 0.073, 0.13, 0.073, glaze);
    const greens = ['#45522b', '#657041', '#313f22', '#7c8343', '#425332'];
    for (let i = 0; i < 6; i++) {
      const height = 0.85 + random() * 0.99;
      const theta = i * 0.36 - 1.14;
      const dx = Math.sin(theta);
      const dy = Math.cos(theta);
      round(x - dx * height * 0.5, y + 0.43 + dy * height * 0.5, z,
        0.012, height, 0.012, '#494025', [0, 0, theta]);
      for (let j = 0; j < 9; j++) {
        const t = height * (0.28 + j * 0.09);
        const side = (j % 2 ? 1 : -1) * (0.48 + random() * 0.88);
        const len = 0.095 + random() * 0.13;
        put(orb, x - dx * t - Math.sin(side + theta) * len,
          y + 0.43 + dy * t + Math.cos(side + theta) * len, z + random() * 0.15,
          0.044 + random() * 0.038, len, 0.027, pick(greens), [0, 0, side + theta]);
      }
    }
  }

  function speaker(x, y, z) {
    box(x, y + 0.99, z - 0.55, 1.16, 1.98, 1.1, wood);
    box(x, y + 0.99, z, 1.09, 1.92, 0.055, '#352e25');
    for (const [h, r] of [[0.67, 0.468], [1.49, 0.229]]) {
      face(x, y + h, z + 0.045, r, 0.052, '#151413');
      face(x, y + h, z + 0.077, r * 0.91, 0.015, '#746552');
      face(x, y + h, z + 0.09, r * 0.855, 0.018, '#191717');
      face(x, y + h, z + 0.11, r * 0.68, 0.023, '#564e41');
      put(orb, x, y + h, z + 0.126, r * 0.34, r * 0.34, 0.094, '#25221e');
    }
    box(x + 0.33, y + 0.147, z + 0.05, 0.21, 0.065, 0.016, brass);
  }

  function turntable(x, y, z) {
    const chassis = silver ? '#a0a8b0' : '#37312b';
    box(x, y + 0.18, z, 2.34, 0.36, 1.4, chassis);
    box(x, y + 0.18, z + 0.71, 2.26, 0.3, 0.04, silver ? '#ccd2d5' : '#b99f7e');
    box(x - 0.26, y + 0.18, z + 0.741, 1.02, 0.15, 0.023, '#242324');
    for (let i = 0; i < 12; i++) {
      box(x - 0.68 + i * 0.072, y + 0.18, z + 0.76, 0.033, 0.021 + random() * 0.072, 0.02,
        tint(night ? '#ffab4c' : '#ffe2a9', 2), undefined, luminous);
    }
    for (const dx of [-0.97, 0.45, 0.66, 0.94]) {
      face(x + dx, y + 0.18, z + 0.8, dx === 0.94 ? 0.116 : 0.071, 0.136, '#deded6');
    }
    box(x, y + 0.47, z, 2.3, 0.19, 1.42, silver ? '#cfd3d4' : wood);
    round(x - 0.2, y + 0.64, z, 0.78, 0.14, 0.71, '#21201d');
    round(x - 0.2, y + 0.68, z, 0.785, 0.025, 0.715, '#b2ada4');
    round(x - 0.2, y + 0.76, z, 0.025, 0.14, 0.025, '#aba59d');
    round(x + 0.91, y + 0.72, z - 0.43, 0.1, 0.31, 0.1, chassis);
    box(x + 0.68, y + 0.877, z, 0.037, 0.045, 1.02, '#dcd8cd', [0, -0.49, 0]);
    box(x + 0.432, y + 0.833, z + 0.45, 0.12, 0.12, 0.2, '#322d24');
  }

  function vinyl(x, y, z, radius, label) {
    face(x, y, z, radius, 0.045, '#131418');
    // Concentric reflected bands with a soft pair of highlights on opposite sides.
    const grooves = new THREE.RingGeometry(radius * 0.36, radius * 0.97, 64, 8);
    const positions = grooves.attributes.position;
    const colors = [];
    for (let i = 0; i < positions.count; i++) {
      const a = Math.atan2(positions.getY(i), positions.getX(i));
      const light = 0.008 + 0.085 * Math.cos(a + 0.75) ** 14 + (i % 2) * 0.003;
      colors.push(light, light * 1.08, light * 1.17);
    }
    grooves.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const band = new THREE.Mesh(grooves, new THREE.MeshBasicMaterial({ vertexColors: true }));
    band.position.set(x, y, z + 0.026);
    scene.add(band);
    face(x, y, z + 0.032, radius * 0.326, 0.02, label);
    face(x, y, z + 0.052, radius * 0.038, 0.02, '#241f1e');
  }

  function curtain(x, width, z) {
    const geometry = new THREE.PlaneGeometry(width, 10, 136, 12);
    const positions = geometry.attributes.position;
    const colors = [];
    for (let i = 0; i < positions.count; i++) {
      const u = positions.getX(i);
      const v = positions.getY(i);
      const phase = u * 15 + 0.38 * Math.cos(7 * u) + Math.sin(v * 0.48 + u) * 0.7;
      const fold = Math.sin(phase) + 0.35 * Math.sin(phase * 2 + 0.75);
      positions.setZ(i, 0.15 * fold);
      positions.setX(i, u * (1 - v * 0.025));
      const color = tint('#faf1e3', (1.02 + 0.35 * fold) * (1 - 0.31 * u / width));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const drape = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    drape.position.set(x, 2, z);
    scene.add(drape);
  }

  function exterior() {
    if (night) {
      const lights = ['#fff2c5', '#a4cfff', '#f9944c', '#7795c5', '#ffcc72'];
      for (let i = 0; i < 46; i++) {
        const x = -22 + random() * 30;
        const y = -1.2 + random() * 11;
        const z = -15 - random() * 19;
        const width = 1.6 + random() * 2.1;
        box(x, y - 6.5, z, width, 13, 2.5, tint('#1e3551', 0.35 + random()), undefined, luminous);
        for (let row = 0; row < 13; row++) {
          for (let col = 0; col < 4; col++) {
            if (random() < 0.54) continue;
            const wx = x + (col - 1.5) * width * 0.2;
            box(wx, y - 0.34 - row * 0.58, z + 1.27, 0.08 + random() * 0.17, 0.17, 0.03,
              tint(pick(lights), 0.15 + random() ** 4 * 5.8), undefined, luminous);
          }
        }
      }
    } else {
      // Backlit garden beyond the glazing, at three different focal distances.
      for (let i = 0; i < 56; i++) {
        const x = -15 + random() * 13;
        const y = -3 + random() * 7 + (x + 7) * 0.22;
        const z = -13 - random() * 11;
        const leaf = pick(['#788451', '#839367', '#c8c678', '#93a86a', '#596950']);
        for (let j = 0; j < 20; j++) {
          const r = 0.16 + random() ** 2 * 0.66;
          put(leafBlob, x + random() * 2.3, y + random() * 2, z + random(), r, r * 0.83, r,
            tint(leaf, 0.62 + random() * 1.32), undefined, luminous);
        }
      }
    }
    const jamb = night ? '#1b2028' : '#ddd0b6';
    for (const x of [-10, -7.25, -4.4, -1.42, ...(night ? [1.38] : [])]) {
      box(x, 2, -8.8, 0.13, 10, 0.38, jamb);
    }
    for (const y of [-0.56, 2.55, 5.68]) box(-5.8, y, -8.76, 14.4, 0.115, 0.42, jamb);
    if (!night) {
      curtain(-6.87, 2.62, -6.97);
      curtain(-1.93, 1.67, -7.32);
    }
  }

  // Bake window and reveal shadows into the plaster mesh vertices.
  function plaster(left, right) {
    const geometry = new THREE.PlaneGeometry(right - left, 12, 136, 96);
    const pos = geometry.attributes.position;
    const colors = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (right + left) / 2;
      const y = pos.getY(i) + 2;
      const u = x + 0.72 * y;
      const soft = (a, b) => THREE.MathUtils.smoothstep(u, a, b);
      const sun = soft(-0.5, 0.2) - soft(1.25, 1.82) + soft(1.92, 2.44) - soft(3.35, 4.14);
      const occlusion = THREE.MathUtils.smoothstep(x, left, left + 1.05)
        * (1 - 0.58 * THREE.MathUtils.smoothstep(x, 1.9, 3.46));
      const value = 0.64 + 0.16 * Math.min(y * 0.5, 1) + 0.54 * sun;
      const color = tint(silver ? '#c0ced9' : '#eddbbf', value * (0.54 + 0.46 * occlusion));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const wall = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    wall.position.set((right + left) / 2, 2, -8.48);
    scene.add(wall);
  }

  function mushroom(x, y, z) {
    const shade = night ? '#d37339' : '#b35a31';
    round(x, y + 0.045, z, 0.325, 0.09, 0.325, brass);
    round(x, y + 0.58, z, 0.046, 1.1, 0.046, brass);
    put(lamp, x, y + 1.08, z, 0.663, 0.508, 0.663, tint(shade, night ? 1.85 : 1.06));
    round(x, y + 1.065, z, 0.65, 0.046, 0.65, tint('#ffcb7d', 3), undefined, luminous);
    put(orb, x, y + 1.045, z, 0.24, 0.122, 0.236, tint('#ffdc91', 4), undefined, luminous);
    glow(x, y + 0.86, z, '#ff9f49', night ? 5.9 : 2.6, 4.35);
  }

  function gallery() {
    plaster(-12, 15);
    box(0, -1.82, -7, 32, 0.3, 12, '#acb1b9');
    // A tall clerestory, recessed fins, and a run of floating LP displays.
    for (let i = 0; i < 16; i++) {
      box(-2.6 - i * 0.54, 2, -7.38 + i * 0.12, 0.17, 10, 1.2, '#d4d5d3', [0, 0.27, 0]);
      box(-2.86 - i * 0.54, 2, -8.1, 0.14, 10, 0.08, tint('#ddf4ff', 1.8), undefined, luminous);
    }
    for (let i = 0; i < 5; i++) {
      const x = 2.7 + i * 2.52;
      box(x, 1.2, -7.64, 2.32, 7, 0.48, i % 2 ? '#9eaeb9' : '#cfdae1');
      box(x - 1.246, 1.2, -7.72, 0.06, 7, 0.12, tint('#dcf7ff', 3), undefined, luminous);
      box(x, 0.57, -7.28, 1.69, 1.69, 0.128, '#e3e6e7');
      vinyl(x, 0.57, -7.12, 0.68, ['#bf5328', '#d3c9ad', '#2b657e'][i % 3]);
      box(x, -0.55, -6.8, 2.4, 0.17, 1.08, '#b3bfc3');
    }
    box(-3.16, -1.21, -5.96, 3.3, 1.58, 1.8, '#adb7bb');
    turntable(-3.23, -0.41, -5.97);
  }

  if (silver) {
    gallery();
  } else {
    exterior();
    if (night) {
      box(7.36, 2, -8.47, 12, 10, 0.3, '#573227');
      glow(4.89, 1.94, -4.69, '#ffc284', 9.45, 6);
      glow(-4.69, 1.98, -4.95, '#ffb773', 9.22, 6);
    } else {
      plaster(-1.57, 14);
      box(-1.38, 2, -7.87, 0.4, 10, 1.45, '#ebe3d4');
    }

    // Leave room above the stereo for the archive title and the garden.
    consoleUnit(-4.42, -0.68, -6.37, 6.54);
    turntable(-3.65, -0.68, -6.32);
    speaker(-6.02, -0.68, -5.78);
    if (!night) branches(-5.27, -0.68, -6.23);
    // An open record sleeve resting against the sill.
    vinyl(-1.99, -0.056, -6.94, 0.627, '#c77239');
    box(-2.69, -0.022, -6.85, 1.28, 1.32, 0.047, '#ded7bf');

    cabinet(4.48, -1.56, -7.19, 2.34, 4);
    cabinet(6.83, -1.56, -7.19, 2.34, 4);
    consoleUnit(5.12, -0.56, -5.82, 6.96);
    speaker(4.26, -0.56, -5.38);
    mushroom(2.71, -0.56, -5.86);
  }

  for (const [geometry, byMaterial] of batches) {
    for (const [material, items] of byMaterial) {
      const batch = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(([matrix, color], i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, color);
      });
      scene.add(batch);
    }
  }
  return scene;
}
