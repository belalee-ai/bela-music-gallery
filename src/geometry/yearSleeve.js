import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seededRandom } from '../materials/cdTextures.js';

const SIZE = 1.54;
const WINDOW = { x: .213, y: -.225, r: .451 };
const TAU = Math.PI * 2;

function canvas(size) {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = size;
  return sheet.getContext('2d');
}

function texture(ctx, colour = true) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  if (colour) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Warp and weft alternate over each other. Yarn thickness and colour vary
// along each strand. The same weave drives the ink, the relief and the cloth.
function linen() {
  const ctx = canvas(256);
  const rand = seededRandom(2026);
  const pixels = ctx.createImageData(256, 256);
  const threads = Array.from({ length: 64 }, () => rand() * 26 - 13);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x + .54 * Math.sin(TAU * y / 64)) / 8;
      const v = (y + .42 * Math.sin(TAU * x / 128)) / 8;
      const a = 21 * Math.cos(u * TAU) + threads[Math.round(u) % 32];
      const b = 19 * Math.cos(v * TAU) + threads[32 + Math.round(v) % 32];
      const weight = .5 + .5 * Math.cos(u * Math.PI) * Math.cos(v * Math.PI);
      const level = 215 + a * weight + b * (1 - weight) + (rand() - .5) * 51;
      const i = (x + y * 256) * 4;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = level;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return ctx;
}

function letterpress(cloth) {
  function print(isHeight) {
    const ctx = canvas(1536);
    ctx.scale(1.5, 1.5);
    ctx.fillStyle = isHeight ? '#f4f4f4' : '#fff6dd';
    ctx.fillRect(0, 0, 1024, 1024);
    const hinge = ctx.createLinearGradient(54, 0, 97, 0);
    for (const [stop, colour] of [[0,'#341e1126'], [.37,'#00000000'], [.46,'#502d1659'],
      [.53,'#2f14042a'], [.62,'#ffffffa6'], [1,'#fff0']]) hinge.addColorStop(stop, colour);
    ctx.fillStyle = hinge;
    ctx.fillRect(54, 0, 43, 1024);
    const type = (colour, offset) => {
      ctx.fillStyle = colour;
      ctx.font = '400 368px Georgia, "Times New Roman", serif';
      ctx.fillText('2026', 100, 315 + offset, 856);
      ctx.font = '600 53px "Songti SC", "STSong", "Noto Serif CJK SC", serif';
      ctx.fillText('年度唱片集', 115, 443 + offset);
    };
    if (!isHeight) type('#fffef6', 2.6);
    type(isHeight ? '#575757' : '#272421', 0);
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = isHeight ? 1 : .62;
    ctx.fillStyle = ctx.createPattern(cloth.canvas, 'repeat');
    ctx.fillRect(0, 0, 1536, 1536);
    return texture(ctx, !isHeight);
  }
  const height = print(true);
  return new THREE.MeshStandardMaterial({
    map: print(false), roughness: 1, roughnessMap: height, bumpMap: height, bumpScale: .0022,
  });
}

// Die-cut the board. The bevel around the aperture and the record below it
// have different depths and pick up the room light independently.
function frontBoard(cloth, edge) {
  const shape = new THREE.Shape();
  const b = SIZE / 2 - .005;
  shape.moveTo(-.717, -b);
  shape.lineTo(b, -b);
  shape.lineTo(b, b);
  shape.lineTo(-.717, b);
  shape.closePath();
  const cut = new THREE.Path();
  cut.absarc(WINDOW.x, WINDOW.y, WINDOW.r, 0, TAU, true);
  shape.holes.push(cut);
  const board = new THREE.ExtrudeGeometry(shape, {
    depth: .03, bevelSize: .004, bevelThickness: .004, bevelSegments: 3, curveSegments: 96,
  });
  const { position, uv } = board.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, position.getX(i) / SIZE + .5, position.getY(i) / SIZE + .5);
  }
  const mesh = new THREE.Mesh(board, [letterpress(cloth), edge]);
  mesh.position.z = .111;
  return mesh;
}

// Anisotropic reflections follow the tangent of the grooves. Working in the
// sleeve's local frame keeps the two light fans moving as the box turns.
function pressing() {
  const radius = WINDOW.r + .006;
  const record = new THREE.Group();
  record.position.set(WINDOW.x, WINDOW.y, .125);
  const vinyl = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 p;
      varying vec2 eye;
      void main() {
        p = uv * 2.0 - 1.0;
        vec4 world = modelMatrix * vec4(position, 1.);
        vec3 view = normalize(cameraPosition - world.xyz);
        eye = vec2(dot(view, modelMatrix[0].xyz), dot(view, modelMatrix[1].xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec2 eye;
      float glint(vec2 source, float width) {
        return pow(abs(dot(normalize(p), normalize(source + eye * 1.65))), width);
      }
      void main() {
        float r = length(p);
        float aa = max(fwidth(r), .0001);
        float key = .136 * glint(vec2(-.43, .77), 13.) + .16 * glint(vec2(-.43, .77), 84.);
        float fill = .082 * glint(vec2(.78, .42), 38.);
        vec3 sheen = vec3(.98, 1., 1.04) * key + vec3(1., .8, .62) * fill;
        float phase = 6.2831853 * (r * 76. + sin(52. * r) * .1);
        float groove = cos(phase) * (1. - smoothstep(.28, .7, aa * 76.));
        groove += .59 * cos(214. * r + .69 * sin(r * 49.)) * (1. - smoothstep(.36, .8, aa * 34.));
        float tracks = min(min(abs(r - .54), abs(r - .706)), min(abs(r - .808), abs(r - .932)));
        float cuts = 1. - smoothstep(.002, .002 + aa, tracks);
        float runout = 1. - smoothstep(.37 - aa, .37 + aa, r);
        float edge = smoothstep(.955, .966, r);
        vec3 colour = vec3(.012, .013, .016) + sheen * (.76 + .1 * sin(35. * r));
        colour *= 1. + groove * .31;
        colour *= 1. - .54 * max(cuts, max(runout, edge));
        colour += (.012 + sheen * 1.4) * (1. - smoothstep(.002, .002 + aa, abs(r - .969)));
        colour *= 1. - .8 * smoothstep(.916, .99, r + .012 * p.y);
        gl_FragColor = vec4(colour, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  record.add(new THREE.Mesh(new THREE.RingGeometry(radius * .30, radius, 192), vinyl));
  const label = canvas(384);
  label.fillStyle = '#bd4529';
  label.fillRect(0, 0, 384, 384);
  const rand = seededRandom(145);
  for (let i = 0; i < 16000; i++) {
    label.fillStyle = rand() < .5 ? '#ffdaa131' : '#36130620';
    label.fillRect(rand() * 384, rand() * 384, 2, 1);
  }
  for (const [r, ink] of [[184, '#591705'], [177, '#ffdcc98c'], [105, '#8b311f'], [101, '#ffb992a1']]) {
    label.beginPath();
    label.arc(192, 192, r, 0, TAU);
    label.strokeStyle = ink;
    label.lineWidth = 2;
    label.stroke();
  }
  const paper = new THREE.Mesh(new THREE.RingGeometry(.014, radius * .314, 128),
    new THREE.MeshStandardMaterial({ map: texture(label), roughness: .85 }));
  paper.position.z = .001;
  record.add(paper, new THREE.Mesh(new THREE.CircleGeometry(.015, 48),
    new THREE.MeshBasicMaterial({ color: '#160d0a' })));
  return record;
}

// A clothbound volume with twelve liners and a recessed pressing in the cover.
export function createYearSleeve() {
  const sleeve = new THREE.Group();
  const cloth = linen();
  const edge = new THREE.MeshStandardMaterial({ color: '#cdba97', roughness: .92 });
  sleeve.add(frontBoard(cloth, edge));
  const back = new THREE.Mesh(new RoundedBoxGeometry(1.49, SIZE, .037, 3, .007), edge);
  back.position.set(.024, 0, -.126);
  sleeve.add(back);
  const pages = new THREE.InstancedMesh(new RoundedBoxGeometry(1.437, 1.5, .0168, 2, .0018),
    new THREE.MeshStandardMaterial({ color: '#978473', roughness: .96 }), 12);
  for (let i = 0; i < 12; i++) {
    pages.setMatrixAt(i, new THREE.Matrix4().makeTranslation(.021, 0, (i - 5.5) * .018));
  }
  sleeve.add(pages);
  const spineWeave = texture(cloth, false);
  spineWeave.wrapT = THREE.RepeatWrapping;
  spineWeave.repeat.set(1, 6);
  const spine = new THREE.Mesh(new RoundedBoxGeometry(.097, SIZE, .295, 5, .019),
    new THREE.MeshStandardMaterial({
      color: '#a43420', roughness: .92, map: spineWeave, bumpMap: spineWeave, bumpScale: .002,
    }));
  spine.position.x = -.724;
  sleeve.add(spine);
  for (const part of sleeve.children) part.castShadow = part.receiveShadow = true;
  sleeve.add(pressing());
  return sleeve;
}
