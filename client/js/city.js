// المدينة: شوارع، أبراج، محلات بتدخلها من جوه، بيوت بأبواب، شرطة وسجن، مستشفى، بنزينات، معارض
// كل المباني الثابتة بتتجمع في عدد قليل من الـ meshes عشان الأداء على الموبايل
import * as THREE from 'three';
import { Character } from './character.js';
import { buildVehicle } from './vehicles.js';

const S = window.SHARED;
const L = S.LAYOUT;
const T = S.CITY.TOP;
const ST = S.SHOP_T, HT = S.HOUSE_T;

// ======================= تجميع الـ geometry =======================
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3();
const _c = new THREE.Color();
const TEMPLATES = new Map();
function template(key, make) {
  let t = TEMPLATES.get(key);
  if (!t) {
    let g = make();
    if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    t = { pos: g.attributes.position.array, nor: g.attributes.normal.array };
    TEMPLATES.set(key, t);
  }
  return t;
}
const TBOX = () => template('box', () => new THREE.BoxGeometry(1, 1, 1));
const TCYL = () => template('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 14));
const TPRISM = () => template('prism', () => {
  // سقف جملون: المقطع مثلث على محور z والسلسلة على x
  const g = new THREE.BufferGeometry();
  const v = [
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5,
  ];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return g;
});

class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  add(t, matrix, color) {
    _c.set(color);
    _n3.getNormalMatrix(matrix);
    const e = matrix.elements, n = _n3.elements;
    const P = t.pos, N = t.nor;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      this.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      let nx = n[0] * N[i] + n[3] * N[i + 1] + n[6] * N[i + 2], ny = n[1] * N[i] + n[4] * N[i + 1] + n[7] * N[i + 2], nz = n[2] * N[i] + n[5] * N[i + 1] + n[8] * N[i + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      this.nor.push(nx / l, ny / l, nz / l);
      this.col.push(_c.r, _c.g, _c.b);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingSphere();
    return g;
  }
}

// شيدر بيرسم شبابيك على الأبراج وبينورها بالليل، وخطوط الشوارع
function worldPosInject(sh) {
  sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
    vec4 cwp = modelMatrix * vec4(transformed, 1.0);
    vWPos = cwp.xyz;
    vWN = normalize(mat3(modelMatrix) * objectNormal);`);
}
// نسيج ضوضاء بنستخدمه في الخامات (أسفلت، خرسانة، بلاط)
let NOISE = null;
function noiseTex() {
  if (NOISE) return NOISE;
  const N = 256, c = document.createElement('canvas'); c.width = N; c.height = N;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(N, N);
  const R = S.rngFrom(4242);
  // ضوضاء بطبقات (ناعمة + خشنة) في القنوات المختلفة
  const grid = (sc) => { const g = []; for (let i = 0; i < sc * sc; i++) g.push(R()); return (x, y) => { const fx = x / N * sc, fy = y / N * sc, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy; const v = (a, b) => g[((b % sc + sc) % sc) * sc + ((a % sc + sc) % sc)]; const s = (t) => t * t * (3 - 2 * t); const a1 = v(ix, iy) + (v(ix + 1, iy) - v(ix, iy)) * s(tx), a2 = v(ix, iy + 1) + (v(ix + 1, iy + 1) - v(ix, iy + 1)) * s(tx); return a1 + (a2 - a1) * s(ty); }; };
  const n1 = grid(8), n2 = grid(32), n3 = grid(4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    const fine = R();
    img.data[k] = Math.floor((n2(x, y) * 0.5 + fine * 0.5) * 255);
    img.data[k + 1] = Math.floor(n1(x, y) * 255);
    img.data[k + 2] = Math.floor(n3(x, y) * 255);
    img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  NOISE = new THREE.CanvasTexture(c);
  NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping;
  NOISE.colorSpace = THREE.NoColorSpace;
  return NOISE;
}

// مباني خرسانة بشبابيك إزاز عاكسة وإطارات وبلاطات أدوار
function facadeMaterial(uNight) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.uniforms.uNoise = { value: noiseTex() };
    worldPosInject(sh);
    sh.fragmentShader = 'uniform float uNight;\nuniform sampler2D uNoise;\nvarying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float isWall = 1.0 - step(0.5, abs(vWN.y));
        float wu = abs(vWN.x) > 0.5 ? vWPos.z : vWPos.x;
        float wv = vWPos.y - ${T.toFixed(2)};
        vec2 wcell = vec2(floor(wu / 3.2), floor(wv / 3.4));
        vec2 wf = vec2(fract(wu / 3.2), fract(wv / 3.4));
        float upper = step(4.2, wv);
        float frameO = isWall * upper * step(0.13, wf.x) * step(wf.x, 0.87) * step(0.18, wf.y) * step(wf.y, 0.86);
        float win = isWall * upper * step(0.17, wf.x) * step(wf.x, 0.83) * step(0.22, wf.y) * step(wf.y, 0.82);
        float mull = win * (1.0 - step(0.012, abs(wf.x - 0.5)));
        win *= 1.0 - mull;
        float slab = isWall * upper * (1.0 - step(0.05, wf.y));
        float wh = fract(sin(dot(wcell + vec2(vWN.x * 7.0 + vWN.z * 3.0, vWN.z * 13.0), vec2(12.9898, 78.233))) * 43758.5453);
        vec4 nz = texture2D(uNoise, vec2(wu, wv) / 6.0);
        diffuseColor.rgb *= 0.86 + nz.r * 0.16 + nz.b * 0.08;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, slab);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.79, 0.8), (frameO - win) * 0.9);
        vec3 glassCol = mix(vec3(0.05, 0.08, 0.11), vec3(0.12, 0.15, 0.18), wh);
        diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, win);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.06, win);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.75, win);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += win * step(0.45, wh) * uNight * mix(vec3(1.0, 0.78, 0.45), vec3(0.85, 0.92, 1.0), step(0.8, wh)) * 1.6;`);
  };
  m.customProgramCacheKey = () => 'facade2';
  return m;
}

// أبراج إزاز كاملة (Curtain wall) بإطارات ألومنيوم
function curtainMaterial(uNight) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    worldPosInject(sh);
    sh.fragmentShader = 'uniform float uNight;\nvarying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float isWall = 1.0 - step(0.5, abs(vWN.y));
        float wu = abs(vWN.x) > 0.5 ? vWPos.z : vWPos.x;
        float wv = vWPos.y - ${T.toFixed(2)};
        vec2 wf = vec2(fract(wu / 1.6), fract(wv / 3.4));
        vec2 wcell = vec2(floor(wu / 1.6), floor(wv / 3.4));
        float frame = isWall * max(1.0 - step(0.035, wf.x), max(1.0 - step(0.06, wf.y), step(0.94, wf.y)));
        float wh = fract(sin(dot(floor(wcell / vec2(3.0, 1.0)) + vec2(vWN.x * 5.0, vWN.z * 9.0), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + wh * 0.15), vec3(0.72, 0.75, 0.78), frame);
        float win = isWall * (1.0 - frame) * step(4.2, wv);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.35, frame);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += win * step(0.5, wh) * uNight * vec3(0.95, 0.85, 0.65) * 1.2;`);
  };
  m.customProgramCacheKey = () => 'curtain';
  return m;
}

// أسفلت بتشققات وبقع + خطوط الشوارع
function asphaltMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#34363a', roughness: 0.9 });
  const P = S.CITY.PITCH.toFixed(1);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTex() };
    worldPosInject(sh);
    sh.fragmentShader = 'uniform sampler2D uNoise;\nvarying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vWPos.xz;
      vec2 mm = mod(q - 32.0, ${P});
      vec2 d = min(mm, ${P} - mm);
      float rx = step(d.y, 7.0), rz = step(d.x, 7.0);
      float dashX = rx * (1.0 - rz) * step(abs(d.y - 0.0), 0.2) * step(0.06, d.y);
      float dashZ = rz * (1.0 - rx) * step(abs(d.x - 0.0), 0.2) * step(0.06, d.x);
      float laneX = rx * (1.0 - rz) * step(abs(d.y - 3.5), 0.07) * step(fract(q.x / 6.0), 0.5);
      float laneZ = rz * (1.0 - rx) * step(abs(d.x - 3.5), 0.07) * step(fract(q.y / 6.0), 0.5);
      float cwX = rx * step(7.6, d.x) * step(d.x, 10.6) * step(d.y, 6.3) * step(fract(q.y / 1.2), 0.55);
      float cwZ = rz * step(7.6, d.y) * step(d.y, 10.6) * step(d.x, 6.3) * step(fract(q.x / 1.2), 0.55);
      float stopX = rx * step(11.0, d.x) * step(d.x, 11.4) * step(d.y, 6.3);
      float stopZ = rz * step(11.0, d.y) * step(d.y, 11.4) * step(d.x, 6.3);
      float edge = (rx * (1.0 - rz) * step(6.3, d.y) * step(d.y, 6.45)) + (rz * (1.0 - rx) * step(6.3, d.x) * step(d.x, 6.45));
      vec4 n1 = texture2D(uNoise, q / 7.0);
      vec4 n2 = texture2D(uNoise, q / 53.0);
      float crack = smoothstep(0.495, 0.5, n2.g) * (1.0 - smoothstep(0.5, 0.505, n2.g));
      float wear = (rx * (1.0 - rz) * (1.0 - smoothstep(0.4, 1.2, abs(d.y - 1.75))) + rz * (1.0 - rx) * (1.0 - smoothstep(0.4, 1.2, abs(d.x - 1.75)))) * 0.12;
      diffuseColor.rgb *= 0.72 + n1.r * 0.3 + n2.b * 0.18 - wear;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08), crack * 0.6);
      float paintN = 0.75 + n1.r * 0.25;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.76, 0.16) * paintN, max(dashX, dashZ) * 0.92);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93) * paintN, max(max(max(cwX, cwZ), max(laneX, laneZ)), max(max(stopX, stopZ), edge)) * 0.88);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = 0.78 + n1.r * 0.18;`);
  };
  m.customProgramCacheKey = () => 'asphalt2';
  return m;
}

// الرصيف: بلاط بفواصل، والجنينة: عشب بدرجات
function sidewalkMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTex() };
    worldPosInject(sh);
    sh.fragmentShader = 'uniform sampler2D uNoise;\nvarying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vWPos.xz;
      float top = step(0.5, vWN.y);
      float grass = step(diffuseColor.r * 1.15, diffuseColor.g) * step(diffuseColor.b * 1.3, diffuseColor.g);
      vec4 n = texture2D(uNoise, q / 3.0);
      vec4 n2 = texture2D(uNoise, q / 17.0);
      vec2 t = fract(q / 1.5);
      float joint = top * (1.0 - grass) * max(1.0 - step(0.03, t.x), 1.0 - step(0.03, t.y));
      float tileTone = fract(sin(dot(floor(q / 1.5), vec2(12.9898, 78.233))) * 43758.5453);
      diffuseColor.rgb *= mix(0.9 + tileTone * 0.1 + n.r * 0.08, 0.7 + n.r * 0.35 + n2.g * 0.2, grass);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6, joint);`);
  };
  m.customProgramCacheKey = () => 'sidewalk';
  return m;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const SHOP_OUTFIT = {
  supermarket: '#27ae60', cafe: '#795548', restaurant: '#e67e22', clothing: '#8e44ad', jewelry: '#111111',
  weapons: '#2c3e50', cardealer: '#2980b9', motodealer: '#c0392b', gas: '#f1c40f',
};

export class City {
  constructor(world) {
    this.world = world;
    this.scene = world.scene;
    this.colliders = world.colliders;
    this.q = world.q;
    this.uNight = { value: 0 };
    this.batches = new Map();
    this.interactables = [];
    this.interiors = [];
    this.cashiers = [];
    this.shopRefs = new Map();
    this.houseDoors = new Map();
    this.houseFurniture = new Map();
    this.lotVehicles = [];
    this.roofMeshes = [];
    this.mats = {
      plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      facade: facadeMaterial(this.uNight),
      curtain: curtainMaterial(this.uNight),
      sidewalk: sidewalkMaterial(),
      paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.95, roughness: 0.2 }),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      glass: world.windowMat,
      light: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 0.2 }),
    };
    // النور بياخد لون الـ vertex بدل الأبيض
    this.mats.light.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb;');
    };
    this.mats.light.customProgramCacheKey = () => 'citylight';
    this.dummy = new THREE.Object3D();
    this.treeSpots = [];
    this.lampSpots = [];
    this.acSpots = [];
    this.storeSigns = [];

    this.buildGround();
    for (const b of L.blocks) this.buildBlock(b);
    for (const b of L.buildings) this.buildTower(b);
    for (const s of L.shops) this.buildShop(s);
    for (const h of L.houses) this.buildHouse(h);
    this.buildDoorsInstanced();
    this.buildParkedCars();
    this.buildLampsAndTrees();
    this.buildTrafficLights();
    this.buildStoreSigns();
    this.flush();
    this.buildMapCanvas();
  }

  // ---------- أدوات الإضافة ----------
  batch(layer, x, z) {
    const key = layer + '|' + Math.floor(x / 160) + ',' + Math.floor(z / 160);
    let b = this.batches.get(key);
    if (!b) { b = { layer, batch: new Batch() }; this.batches.set(key, b); }
    return b.batch;
  }
  addT(layer, t, x, y, z, sx, sy, sz, color, ry = 0) {
    _e.set(0, ry, 0); _q.setFromEuler(_e);
    _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.batch(layer, x, z).add(t, _m, color);
  }
  box(layer, x, y, z, sx, sy, sz, color, ry = 0) { this.addT(layer, TBOX(), x, y, z, sx, sy, sz, color, ry); }
  cyl(layer, x, y, z, r, h, color) { this.addT(layer, TCYL(), x, y, z, r, h, r, color, 0); }
  // صندوق بإحداثيات محلية لمبنى (o: x,z,theta) - y من فوق الرصيف
  lbox(o, layer, lx, ly, lz, sx, sy, sz, color, coll = false) {
    const w = S.toWorld(o, lx, lz);
    this.box(layer, w.x, T + ly, w.z, sx, sy, sz, color, o.theta);
    if (coll) this.lcoll(o, lx, lz, sx, sz);
  }
  lcyl(o, layer, lx, ly, lz, r, h, color, coll = false) {
    const w = S.toWorld(o, lx, lz);
    this.cyl(layer, w.x, T + ly, w.z, r, h, color);
    if (coll) this.colliders.circle(w.x, w.z, r + 0.05);
  }
  lcoll(o, lx, lz, sx, sz) {
    const w = S.toWorld(o, lx, lz);
    const swap = Math.abs(Math.sin(o.theta)) > 0.5;
    const hx = (swap ? sz : sx) / 2, hz = (swap ? sx : sz) / 2;
    return this.colliders.box(w.x - hx, w.z - hz, w.x + hx, w.z + hz);
  }
  interact(o, lx, lz, r, data) {
    const w = S.toWorld(o, lx, lz);
    const it = Object.assign({ x: w.x, z: w.z, r }, data);
    this.interactables.push(it);
    return it;
  }

  // دمج مجموعة meshes ثابتة (عربيات العرض مثلاً) في الـ batches عشان نقلل الـ draw calls
  bake(group) {
    group.updateMatrixWorld(true);
    group.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      const t = template('g:' + o.geometry.uuid, () => o.geometry.clone());
      const mt = o.material;
      const emissive = mt.emissive && mt.emissiveIntensity > 0.5 && mt.emissive.getHexString() !== '000000';
      const layer = emissive ? 'light' : mt.userData.paint ? 'paint' : mt.transparent ? 'glass' : (mt.metalness || 0) > 0.7 ? 'metal' : 'plain';
      const e = o.matrixWorld.elements;
      this.batch(layer, e[12], e[14]).add(t, o.matrixWorld, mt.color ? '#' + mt.color.getHexString() : '#ffffff');
    });
  }

  flush() {
    for (const { layer, batch } of this.batches.values()) {
      const mesh = new THREE.Mesh(batch.build(), this.mats[layer]);
      mesh.castShadow = this.q.shadows && layer !== 'roof' && layer !== 'light';
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      if (layer === 'roof') this.roofMeshes.push(mesh);
    }
    this.batches.clear();
  }

  // ---------- الشوارع والأرصفة ----------
  buildGround() {
    const size = S.CITY.HALF * 2 + 6;
    const g = new THREE.PlaneGeometry(size, size, 1, 1);
    g.rotateX(-Math.PI / 2);
    const asphalt = new THREE.Mesh(g, asphaltMaterial());
    asphalt.position.y = S.CITY.Y + 0.04;
    asphalt.receiveShadow = true;
    this.scene.add(asphalt);
  }

  buildBlock(b) {
    const HB = S.CITY.HB;
    const slabColor = { plaza: '#cdbfa4', park: '#5d9a3c', houses: '#6fa04a', police: '#9a9a96', hospital: '#b9b6ae' }[b.kind] || '#a9a49b';
    this.box('sidewalk', b.x, S.CITY.Y + S.CITY.SIDEWALK / 2, b.z, HB * 2, S.CITY.SIDEWALK + 0.02, HB * 2, slabColor);
    // حواف الرصيف
    for (const [dx, dz, sx, sz] of [[0, HB, HB * 2, 0.35], [0, -HB, HB * 2, 0.35], [HB, 0, 0.35, HB * 2], [-HB, 0, 0.35, HB * 2]]) {
      this.box('plain', b.x + dx, S.CITY.Y + S.CITY.SIDEWALK / 2 + 0.01, b.z + dz, sx, S.CITY.SIDEWALK + 0.04, sz, '#b9b5ad');
    }
    const r = S.rngFrom(b.i * 31 + b.j * 977 + 5);
    if (b.kind === 'houses') {
      // ممر لكل بيت + سور شجر صغير
      for (const lx of [-12.5, 12.5]) for (const lz of [-16.5, 16.5]) {
        const s = Math.sign(lz);
        this.box('plain', b.x + lx, T + 0.03, b.z + lz + s * 6.5, 1.6, 0.04, 4.2, '#c9c0ae');
        const tx = b.x + lx + (r() > 0.5 ? 7 : -7), tz = b.z + lz + s * 6;
        this.treeSpots.push([tx, tz, 0.8 + r() * 0.4]);
        this.colliders.circle(tx, tz, 0.4);
        this.box('plain', b.x + lx - 6.8, T + 0.4, b.z + lz + s * 8.3, 9.4, 0.8, 0.6, '#3f7a2a');
        this.box('plain', b.x + lx + 6.8, T + 0.4, b.z + lz + s * 8.3, 9.4, 0.8, 0.6, '#3f7a2a');
        this.colliders.box(b.x + lx - 11.5, b.z + lz + s * 8.3 - 0.3, b.x + lx - 2.1, b.z + lz + s * 8.3 + 0.3);
        this.colliders.box(b.x + lx + 2.1, b.z + lz + s * 8.3 - 0.3, b.x + lx + 11.5, b.z + lz + s * 8.3 + 0.3);
        // صندوق البوستة
        this.box('plain', b.x + lx + 1.6, T + 0.55, b.z + lz + s * 8.0, 0.1, 1.1, 0.1, '#333333');
        this.box('plain', b.x + lx + 1.6, T + 1.15, b.z + lz + s * 8.0, 0.35, 0.25, 0.25, '#c0392b');
      }
    } else if (b.kind === 'park') {
      this.box('plain', b.x, T + 0.02, b.z, 3, 0.04, 48, '#c9b994');
      this.box('plain', b.x, T + 0.02, b.z, 48, 0.04, 3, '#c9b994');
      this.cyl('plain', b.x + 12, T + 0.02, b.z + 12, 5, 0.06, '#2f86c2');
      for (let k = 0; k < 14; k++) {
        const x = b.x + (r() - 0.5) * 44, z = b.z + (r() - 0.5) * 44;
        if (Math.abs(x - b.x) < 3 || Math.abs(z - b.z) < 3) continue;
        this.treeSpots.push([x, z, 0.9 + r() * 0.5]);
        this.colliders.circle(x, z, 0.45);
      }
      for (const [dx, dz, ry] of [[4, 8, 0], [-4, -8, Math.PI], [8, -4, Math.PI / 2], [-8, 4, -Math.PI / 2]]) this.bench(b.x + dx, b.z + dz, ry);
    } else if (b.kind === 'plaza') this.buildPlaza(b);
    else if (b.kind === 'police') this.buildPolice(b);
    else if (b.kind === 'hospital') this.buildHospital(b);
    else if (b.kind === 'gas') this.buildGas(b);
    else if (b.kind === 'dealer') this.buildDealerLot(b);
    else if (b.kind === 'downtown') {
      for (let k = 0; k < 4; k++) this.treeSpots.push([b.x + (k < 2 ? -23 : 23), b.z + (k % 2 ? -10 : 10), 0.7]);
    }
    for (const [dx, dz] of [[-23.3, -23.3], [23.3, -23.3], [-23.3, 23.3], [23.3, 23.3], [0, 23.3], [0, -23.3], [23.3, 0], [-23.3, 0]]) {
      if (b.kind === 'houses' && (dx === 0 || dz === 0)) continue;
      this.lampSpots.push([b.x + dx, b.z + dz]);
    }
  }

  bench(x, z, ry) {
    const o = { x, z, theta: ry };
    this.lbox(o, 'plain', 0, 0.48, 0, 2.2, 0.1, 0.55, '#7a5230');
    this.lbox(o, 'plain', 0, 0.85, -0.25, 2.2, 0.5, 0.08, '#7a5230');
    for (const lx of [-0.95, 0.95]) this.lbox(o, 'plain', lx, 0.24, 0, 0.08, 0.48, 0.5, '#2b2f36');
    this.colliders.circle(x, z, 0.9);
  }

  buildPlaza(b) {
    // نافورة
    this.cyl('plain', b.x, T + 0.4, b.z, 3.6, 0.8, '#9b958a');
    this.cyl('plain', b.x, T + 1.4, b.z, 0.4, 2.2, '#a8a294');
    this.cyl('plain', b.x, T + 2.6, b.z, 1.2, 0.35, '#a8a294');
    const fw = new THREE.Mesh(new THREE.CircleGeometry(3.25, 40), new THREE.MeshStandardMaterial({ color: '#3d9fd4', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.85, emissive: '#0b3550', emissiveIntensity: 0.3 }));
    fw.rotation.x = -Math.PI / 2; fw.position.set(b.x, T + 0.82, b.z); this.scene.add(fw);
    this.colliders.circle(b.x, b.z, 3.8);
    this.world.setFountain(b.x, T + 2.8, b.z);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + Math.PI / 8;
      this.bench(b.x + Math.cos(a) * 9, b.z + Math.sin(a) * 9, -a - Math.PI / 2);
      this.treeSpots.push([b.x + Math.cos(a) * 16, b.z + Math.sin(a) * 16, 1]);
      this.colliders.circle(b.x + Math.cos(a) * 16, b.z + Math.sin(a) * 16, 0.45);
    }
    for (const [dx, dz] of [[-19, -19], [19, -19], [-19, 19], [19, 19]]) {
      this.box('plain', b.x + dx, T + 0.3, b.z + dz, 5, 0.6, 5, '#8b7b62');
      this.box('plain', b.x + dx, T + 0.62, b.z + dz, 4.6, 0.1, 4.6, '#5b8a2e');
    }
    // يافطة ترحيب
    const sign = canvasTex(512, 256, (ctx, w, h) => {
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 10; ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
      ctx.font = 'bold 66px Tahoma, Arial'; ctx.fillText('أهلاً بيك في دنيا', w / 2, 115);
      ctx.font = 'bold 40px Tahoma, Arial'; ctx.fillStyle = '#ffd34d'; ctx.fillText('ميدان المدينة', w / 2, 195);
    });
    const o = { x: b.x + 6, z: b.z + 20, theta: -0.3 };
    this.lbox(o, 'plain', -1.4, 1.2, 0, 0.15, 2.4, 0.15, '#6b4428');
    this.lbox(o, 'plain', 1.4, 1.2, 0, 0.15, 2.4, 0.15, '#6b4428');
    const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.1), [0, 0, 0, 0, new THREE.MeshStandardMaterial({ map: sign }), 0].map(x => x || new THREE.MeshStandardMaterial({ color: '#5a3a22' })));
    board.position.set(o.x, T + 2.2, o.z); board.rotation.y = o.theta; this.scene.add(board);
    this.colliders.circle(o.x, o.z, 1.4);
  }

  // ---------- الأبراج ----------
  buildTower(b) {
    const hue = b.hue;
    const curtain = hue > 0.62 && b.h > 18;
    const concrete = ['#c9c2b6', '#b5ada2', '#d8cbb5', '#a8a29a', '#c4b49e', '#bfc3c4', '#9c8f86', '#ddd5c7', '#a7a19a', '#cbbfae'];
    const glassTone = ['#1f3a4a', '#26364a', '#2a3f3a', '#33404f', '#1d2c3c'];
    const col = curtain ? glassTone[Math.floor(hue * 13) % glassTone.length] : concrete[Math.floor(hue * concrete.length)];
    const ground = ['#2f3640', '#40372f', '#283845', '#3a3a3a'][Math.floor(hue * 4)];
    this.box('plain', b.x, T + 2.1, b.z, b.w + 0.1, 4.2, b.d + 0.1, ground);
    this.box(curtain ? 'curtain' : 'facade', b.x, T + 4.2 + (b.h - 4.2) / 2, b.z, b.w, b.h - 4.2, b.d, col);
    // كورنيش فوق الأرضي وعلى السطح
    this.box('plain', b.x, T + 4.25, b.z, b.w + 0.5, 0.25, b.d + 0.5, '#d9d4ca');
    this.box('roof', b.x, T + b.h + 0.5, b.z, b.w + 0.3, 1.0, b.d + 0.3, curtain ? '#5c6670' : '#8b857b');
    this.box('roof', b.x, T + b.h + 0.55, b.z, b.w - 0.6, 1.0, b.d - 0.6, '#55534f');
    // واجهات محلات: إزاز بإطارات + مظلات + يافطات
    const r = S.rngFrom(Math.floor(b.x * 13 + b.z * 7));
    const faces = [[0, 1, b.w, 'z'], [0, -1, b.w, 'z'], [1, 0, b.d, 'x'], [-1, 0, b.d, 'x']];
    for (const [fx, fz, len, ax] of faces) {
      const nShops = Math.max(1, Math.floor(len / 9));
      for (let k = 0; k < nShops; k++) {
        const off = -len / 2 + (k + 0.5) * (len / nShops);
        const sw = len / nShops - 1.2;
        const cx = ax === 'z' ? b.x + off : b.x + fx * (b.w / 2 + 0.06);
        const cz = ax === 'z' ? b.z + fz * (b.d / 2 + 0.06) : b.z + off;
        const sx = ax === 'z' ? sw : 0.08, sz = ax === 'z' ? 0.08 : sw;
        this.box('glass', cx, T + 1.75, cz, sx, 2.6, sz, '#ffffff');
        for (const m of [-0.5, 0, 0.5]) {
          const mx = ax === 'z' ? cx + m * sw : cx, mz = ax === 'z' ? cz : cz + m * sw;
          this.box('metal', mx, T + 1.75, mz, ax === 'z' ? 0.08 : 0.12, 2.7, ax === 'z' ? 0.12 : 0.08, '#2b2d30');
        }
        const awn = ['#8e2b2b', '#1f4f7a', '#2e6b3a', '#7a5a1f', '#333333'][Math.floor(r() * 5)];
        const ox = ax === 'z' ? 0 : fx * 0.75, oz = ax === 'z' ? fz * 0.75 : 0;
        this.box('plain', cx + ox, T + 3.35, cz + oz, ax === 'z' ? sw : 1.5, 0.1, ax === 'z' ? 1.5 : sw, awn);
        this.storeSigns.push({ x: cx + (ax === 'z' ? 0 : fx * 0.05), z: cz + (ax === 'z' ? fz * 0.05 : 0), y: T + 3.8, w: Math.min(sw - 0.4, 5.5), ry: Math.atan2(fx, fz), name: Math.floor(r() * 1000) });
      }
    }
    // تكييفات على الواجهة (للخرسانة) وعلى السطح
    if (!curtain) {
      for (const [fx, fz, len, ax] of faces) {
        const floors = Math.floor((b.h - 4.2) / 3.4);
        const cols = Math.floor(len / 3.2);
        for (let k = 0; k < Math.min(10, floors * cols * 0.12); k++) {
          const fl = 1 + Math.floor(r() * floors), cl = Math.floor(r() * cols);
          const along = Math.floor(((ax === 'z' ? b.x : b.z) - len / 2) / 3.2) * 3.2 + (cl + 0.5) * 3.2;
          const y = T + fl * 3.4 + 0.45;
          if (y > T + b.h - 1) continue;
          const x = ax === 'z' ? along : b.x + fx * (b.w / 2 + 0.3), z = ax === 'z' ? b.z + fz * (b.d / 2 + 0.3) : along;
          if (Math.abs(ax === 'z' ? x - b.x : z - b.z) > len / 2 - 0.6) continue;
          this.acSpots.push([x, y, z, Math.atan2(fx, fz)]);
        }
      }
    }
    for (let k = 0; k < 3; k++) this.box('roof', b.x + (r() - 0.5) * b.w * 0.6, T + b.h + 1.5, b.z + (r() - 0.5) * b.d * 0.6, 1.6, 1.0, 1.2, '#9a9a9a');
    if (b.h > 25) { this.addT('roof', TCYL(), b.x + b.w * 0.25, T + b.h + 2.5, b.z - b.d * 0.25, 1.4, 2.6, 1.4, '#7a5a3a'); }
    this.colliders.box(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2);
  }

  // يافطات المحلات كلها في mesh واحد بأطلس صور
  buildStoreSigns() {
    const names = ['صيدلية', 'بنك مصر', 'مخبز', 'موبايلات', 'حلاق', 'مكتبة', 'كوافير', 'عصير', 'شاورما', 'بقالة', 'نضارات', 'ساعات', 'أحذية', 'ورد', 'كهربا', 'بيتزا'];
    const cols = ['#c0392b', '#1f4f7a', '#2e6b3a', '#7a5a1f', '#6c3483', '#117a65', '#b9770e', '#2c3e50'];
    const N = 1024, cellW = 256, cellH = 64;
    const c = document.createElement('canvas'); c.width = N; c.height = N / 4;
    const ctx = c.getContext('2d');
    names.forEach((nm, i) => {
      const x = (i % 4) * cellW, y = Math.floor(i / 4) * cellH;
      ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px Tahoma, Arial'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
      ctx.fillText(nm, x + cellW / 2, y + 45);
    });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const pos = [], uv = [], idx = [];
    this.storeSigns.forEach((sg, i) => {
      const n = sg.name % names.length, u0 = (n % 4) / 4, v1 = 1 - Math.floor(n / 4) / 4, u1 = u0 + 0.25, v0 = v1 - 0.25;
      const hw = sg.w / 2, hh = 0.42, cs = Math.cos(sg.ry), sn = Math.sin(sg.ry);
      const base = pos.length / 3;
      for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) pos.push(sg.x + lx * cs, sg.y + ly, sg.z - lx * sn);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.storeSignMat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.2, roughness: 0.6 });
    const m = new THREE.Mesh(g, this.storeSignMat);
    this.scene.add(m);
  }

  // إشارات مرور في كل تقاطع (بتنور أحمر/أصفر/أخضر)
  buildTrafficLights() {
    const spots = [];
    const lim = S.CITY.RINGS * S.CITY.PITCH + 32;
    for (let ix = -S.CITY.RINGS - 1; ix <= S.CITY.RINGS; ix++) for (let iz = -S.CITY.RINGS - 1; iz <= S.CITY.RINGS; iz++) {
      const cx = ix * S.CITY.PITCH + 32, cz = iz * S.CITY.PITCH + 32;
      if (Math.abs(cx) > lim || Math.abs(cz) > lim) continue;
      spots.push([cx + 7.6, cz + 7.6, 0, 0]);             // للعربيات الماشية على محور x
      spots.push([cx - 7.6, cz - 7.6, -Math.PI / 2, 1]);  // للعربيات الماشية على محور z
    }
    const n = spots.length;
    const metal = new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.6, roughness: 0.45 });
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.11, 5.6, 8).translate(0, 2.8, 0), metal, n);
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 4.2).translate(0, 5.4, -2.1), metal, n);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 1.2, 0.42).translate(0, 4.8, -4.0), new THREE.MeshStandardMaterial({ color: '#16181a', roughness: 0.5 }), n);
    const lens = (dy) => new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8).translate(-0.17, 4.8 + dy, -4.0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), n);
    this.tl = { red: lens(0.36), yellow: lens(0), green: lens(-0.36), spots, phase: -1 };
    spots.forEach(([x, z, ry], i) => {
      this.dummy.position.set(x, T, z); this.dummy.rotation.set(0, ry, 0); this.dummy.scale.set(1, 1, 1); this.dummy.updateMatrix();
      for (const m of [pole, arm, head, this.tl.red, this.tl.yellow, this.tl.green]) m.setMatrixAt(i, this.dummy.matrix);
      this.colliders.circle(x, z, 0.2);
    });
    for (const m of [pole, arm, head, this.tl.red, this.tl.yellow, this.tl.green]) {
      m.instanceMatrix.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere();
      m.castShadow = this.q.shadows && (m === pole || m === arm || m === head); this.scene.add(m);
    }
    this.setTrafficPhase(0);
  }
  setTrafficPhase(phase) {
    if (!this.tl || this.tl.phase === phase) return;
    this.tl.phase = phase;
    // phase: 0 = محور x أخضر، 1 = x أصفر، 2 = z أخضر، 3 = z أصفر
    const on = { red: new THREE.Color('#ff1a1a').multiplyScalar(3), yellow: new THREE.Color('#ffb31a').multiplyScalar(3), green: new THREE.Color('#1aff5a').multiplyScalar(3) };
    const off = new THREE.Color('#202020');
    this.tl.spots.forEach(([, , , axis], i) => {
      const mine = axis === 0 ? (phase === 0 ? 'green' : phase === 1 ? 'yellow' : 'red') : (phase === 2 ? 'green' : phase === 3 ? 'yellow' : 'red');
      for (const c of ['red', 'yellow', 'green']) this.tl[c].setColorAt(i, c === mine ? on[c] : off);
    });
    for (const c of ['red', 'yellow', 'green']) if (this.tl[c].instanceColor) this.tl[c].instanceColor.needsUpdate = true;
  }

  // عربيات راكنة على جنب الشوارع
  buildParkedCars() {
    const count = this.q.parkedCars || 0;
    if (!count) return;
    const R = S.rngFrom(777);
    const models = ['sedan', 'sedan', 'suv', 'pickup', 'sport'];
    const colors = ['#e8e8e8', '#111111', '#7f8c8d', '#2c3e50', '#c0392b', '#a0a4a8', '#1f4f7a', '#d9d2c3'];
    const blocks = L.blocks.filter(b => b.kind === 'downtown' || b.kind === 'houses');
    let made = 0;
    for (let tries = 0; tries < count * 4 && made < count; tries++) {
      const b = blocks[Math.floor(R() * blocks.length)];
      const side = Math.floor(R() * 4);
      const along = (R() - 0.5) * 36;
      const off = 26.4;
      let x, z, ry;
      if (side === 0) { x = b.x + along; z = b.z + off; ry = Math.PI / 2; }
      else if (side === 1) { x = b.x + along; z = b.z - off; ry = -Math.PI / 2; }
      else if (side === 2) { x = b.x + off; z = b.z + along; ry = Math.PI; }
      else { x = b.x - off; z = b.z + along; ry = 0; }
      if (Math.abs(x) > S.CITY.HALF - 3 || Math.abs(z) > S.CITY.HALF - 3) continue;
      const v = buildVehicle(models[Math.floor(R() * models.length)], colors[Math.floor(R() * colors.length)]);
      v.position.set(x, S.CITY.Y + 0.04, z); v.rotation.y = ry;
      this.bake(v);
      this.colliders.circle(x, z, 1.1);
      if (v.userData.length > 4) { const dx = Math.sin(ry) * 1.4, dz = Math.cos(ry) * 1.4; this.colliders.circle(x + dx, z + dz, 0.95); this.colliders.circle(x - dx, z - dz, 0.95); }
      made++;
    }
  }

  // ---------- يافطة مبنى ----------
  sign(o, lx, ly, lz, w, h, text, icon, color) {
    const tex = canvasTex(512, 96, (ctx, W, H) => {
      ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, H - 10, W, 10);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
      ctx.font = 'bold 56px Tahoma, Arial'; ctx.fillText(`${icon} ${text}`, W / 2, 66);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.25 }));
    const p = S.toWorld(o, lx, lz);
    m.position.set(p.x, T + ly, p.z); m.rotation.y = o.theta;
    this.scene.add(m);
    (this.signs || (this.signs = [])).push(m);
    return m;
  }

  // ---------- المحلات (بتدخلها من جوه) ----------
  buildShop(def) {
    const o = def, W = ST.W, D = ST.D, H = ST.H, t = 0.3;
    const type = def.type;
    const info = S.SHOP_TYPES[type];
    const wall = '#e9e2d4', inner = '#f3eee4', trim = info.color;
    const floor = { jewelry: '#2b1d3a', weapons: '#3a3a3a', cafe: '#7a5536', restaurant: '#b5452f', clothing: '#d8d2c8', cardealer: '#d9dde2', motodealer: '#d9dde2' }[type] || '#cfcac0';
    this.lbox(o, 'plain', 0, 0.03, 0, W - 0.2, 0.06, D - 0.2, floor);
    // الحيطان
    const dW = ST.doorW / 2;
    const seg = (x0, x1, z, ly = H / 2, h = H) => this.lbox(o, 'plain', (x0 + x1) / 2, ly, z, x1 - x0, h, t, wall, h === H);
    // الواجهة: حيطة تحت + إزاز + حيطة فوق
    for (const [x0, x1] of [[-W / 2, -dW], [dW, W / 2]]) {
      this.lbox(o, 'plain', (x0 + x1) / 2, 0.5, D / 2, x1 - x0, 1.0, t, trim);
      this.lbox(o, 'glass', (x0 + x1) / 2, 2.2, D / 2, x1 - x0 - 0.4, 2.4, 0.08, '#ffffff');
      this.lbox(o, 'plain', (x0 + x1) / 2, 3.9, D / 2, x1 - x0, 1.0, t, wall);
      this.lcoll(o, (x0 + x1) / 2, D / 2, x1 - x0, t);
    }
    this.lbox(o, 'plain', 0, 3.9, D / 2, ST.doorW, 1.0, t, wall);
    seg(-W / 2, W / 2, -D / 2);
    this.lbox(o, 'plain', -W / 2, H / 2, 0, t, H, D, wall, true);
    this.lbox(o, 'plain', W / 2, H / 2, 0, t, H, D, wall, true);
    // الحيطة اللي بتفصل الأوضة اللي ورا
    const pz = ST.partitionZ, [bx0, bx1] = ST.backDoorX;
    this.lbox(o, 'plain', (-W / 2 + bx0) / 2, H / 2, pz, bx0 + W / 2, H, 0.2, inner, true);
    this.lbox(o, 'plain', (bx1 + W / 2) / 2, H / 2, pz, W / 2 - bx1, H, 0.2, inner, true);
    this.lbox(o, 'plain', (bx0 + bx1) / 2, 3.4, pz, bx1 - bx0, 2.0, 0.2, inner);
    // السقف
    this.lbox(o, 'roof', 0, H + 0.18, 0, W + 0.6, 0.36, D + 0.6, '#5f5a55');
    this.lbox(o, 'roof', 0, H - 0.05, 0, W - 0.4, 0.1, D - 0.4, '#f7f4ee');
    // مظلة ويافطة
    this.lbox(o, 'plain', 0, 3.05, D / 2 + 0.8, W * 0.7, 0.12, 1.6, trim);
    this.sign(o, 0, H - 0.55, D / 2 + 0.17, 9, 1.2, info.label, info.icon, trim);
    // نور جوه
    for (const lx of [-5, 0, 5]) this.lbox(o, 'light', lx, H - 0.15, 2.5, 1.6, 0.06, 0.6, '#fff6dd');
    // الكاشير والكاونتر
    this.lbox(o, 'plain', 0, 0.55, -0.6, 6, 1.1, 0.8, trim, true);
    this.lbox(o, 'plain', 0, 1.13, -0.6, 6.2, 0.06, 0.95, '#3b3b3b');
    this.lbox(o, 'plain', -2, 1.3, -0.6, 0.5, 0.3, 0.4, '#222222');
    // الأوضة اللي ورا: خزنة + ترابيزة + كراتين + سلة + رف
    const sf = ST.safe;
    this.lbox(o, 'plain', sf.x, 0.65, sf.z - 0.1, 1.0, 1.3, 0.9, '#3d4247', true);
    this.lbox(o, 'plain', -3, 0.76, -4.6, 1.6, 0.06, 0.9, '#7a5230', true);
    for (const [lx, lz] of [[-3.7, -4.2], [-2.3, -4.2], [-3.7, -5.0], [-2.3, -5.0]]) this.lbox(o, 'plain', lx, 0.38, lz, 0.06, 0.76, 0.06, '#5a3a22');
    this.lbox(o, 'plain', 2.4, 0.3, -6.0, 1.2, 0.6, 1.0, '#b08a55', true);
    this.lbox(o, 'plain', 2.4, 0.9, -6.0, 1.0, 0.6, 0.8, '#a07a45');
    this.lcyl(o, 'plain', 7.4, 0.45, -3.0, 0.3, 0.9, '#4a6a4a', true);
    this.lbox(o, 'plain', -0.5, 0.8, -6.6, 3.0, 1.6, 0.4, '#7d6b55', true);
    this.lbox(o, 'plain', -0.5, 1.58, -6.6, 3.1, 0.05, 0.45, '#6b5a45');
    // باب الخزنة (بيتفتح لما الخزنة تتسرق)
    const sw = S.toWorld(o, sf.x + 0.45, sf.z + 0.36);
    const door = new THREE.Group();
    door.position.set(sw.x, T + 0.65, sw.z); door.rotation.y = o.theta;
    const dm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.15, 0.08), new THREE.MeshStandardMaterial({ color: '#555b61', roughness: 0.35, metalness: 0.8 }));
    dm.position.x = -0.45; door.add(dm);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16), new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.9, roughness: 0.3 }));
    dial.rotation.x = Math.PI / 2; dial.position.set(-0.45, 0.1, 0.06); door.add(dial);
    this.scene.add(door);
    this.shopRefs.set(def.id, { def, safeDoor: door, safeOpen: 0, note: null });

    this.decorateShop(o, type);

    // الكاشير
    const cashier = new Character(Object.assign({}, S.DEFAULT_CHARACTER, {
      name: 'كاشير', body: S.hash2(def.x | 0, def.z | 0) > 0.5 ? 'female' : 'male', hair: 'short',
      top: type === 'jewelry' || type === 'cardealer' ? 'suit' : 'shirt', topColor: SHOP_OUTFIT[type] || '#2980b9', bottom: 'pants', bottomColor: '#2c3e50',
      skin: S.PALETTES.skin[Math.floor(S.hash2(def.z | 0, 9) * 6)],
    }), { label: false });
    const cp = S.toWorld(o, 0, -1.4);
    cashier.root.position.set(cp.x, T, cp.z);
    cashier.root.rotation.y = o.theta;
    this.scene.add(cashier.root);
    this.cashiers.push({ char: cashier, shop: def.id, anim: 'idle' });

    this.interiors.push({ kind: 'shop', id: def.id, obj: o, hw: W / 2, hd: D / 2 });
    this.interact(o, 0, 0.6, 2.4, { kind: 'shop', shop: def.id, type });
  }

  decorateShop(o, type) {
    const r = S.rngFrom(Math.floor(o.x * 3 + o.z * 11));
    const bright = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6', '#e67e22', '#1abc9c', '#ecf0f1'];
    if (type === 'supermarket' || type === 'gas') {
      const rows = type === 'gas' ? [-4] : [-5, 0, 5];
      for (const lx of rows) {
        this.lbox(o, 'plain', lx, 0.9, 3.6, 0.8, 1.8, 4.2, '#d6d2c8', true);
        for (let lvl = 0; lvl < 3; lvl++) for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
          this.lbox(o, 'plain', lx + s * 0.42, 0.45 + lvl * 0.55, 1.9 + k * 0.62, 0.12, 0.32, 0.45, bright[Math.floor(r() * bright.length)]);
        }
      }
      this.lbox(o, 'glass', 8.6, 1.2, 3.5, 0.6, 2.4, 5, '#ffffff', true);
    } else if (type === 'cafe' || type === 'restaurant') {
      const spots = type === 'cafe' ? [[-6, 3], [-2.5, 4.8], [2.5, 4.8], [6, 3]] : [[-6, 2.5], [-6, 5.2], [-1.5, 3.8], [3, 2.5], [3, 5.2], [7, 3.8]];
      for (const [lx, lz] of spots) {
        this.lcyl(o, 'plain', lx, 0.75, lz, type === 'cafe' ? 0.5 : 0.7, 0.06, type === 'cafe' ? '#f4efe6' : '#ffffff', true);
        this.lcyl(o, 'plain', lx, 0.37, lz, 0.06, 0.74, '#333333');
        for (const s of [-1, 1]) {
          this.lbox(o, 'plain', lx + s * 1.0, 0.45, lz, 0.45, 0.06, 0.45, '#6b4428');
          this.lbox(o, 'plain', lx + s * 1.2, 0.75, lz, 0.06, 0.6, 0.45, '#6b4428');
        }
        if (type === 'restaurant') this.lcyl(o, 'plain', lx, 0.8, lz, 0.18, 0.05, '#e74c3c');
      }
      if (type === 'cafe') { this.lbox(o, 'plain', 2, 1.4, -0.6, 0.5, 0.5, 0.4, '#8a8f96'); this.lbox(o, 'plain', 2.6, 1.3, -0.6, 0.2, 0.3, 0.2, '#ffffff'); }
      else this.lbox(o, 'plain', 2.5, 1.25, -0.6, 2.2, 0.2, 0.6, '#c0392b');
    } else if (type === 'clothing') {
      for (const lz of [2.2, 4.6]) {
        this.lbox(o, 'plain', -4, 1.6, lz, 4.5, 0.05, 0.05, '#bbbbbb');
        for (const lx of [-6.2, -1.8]) this.lbox(o, 'plain', lx, 0.8, lz, 0.06, 1.6, 0.06, '#999999');
        for (let k = 0; k < 9; k++) this.lbox(o, 'plain', -6 + k * 0.5, 1.15, lz, 0.08, 0.85, 0.5, bright[Math.floor(r() * bright.length)]);
        this.colliders && this.lcoll(o, -4, lz, 4.6, 0.6);
      }
      for (const lx of [3, 6]) {
        this.lcyl(o, 'plain', lx, 0.05, 3.5, 0.3, 0.1, '#333333', true);
        this.lcyl(o, 'plain', lx, 1.2, 3.5, 0.17, 0.9, bright[Math.floor(r() * bright.length)]);
        this.lcyl(o, 'plain', lx, 1.8, 3.5, 0.1, 0.25, '#e8d9c8');
      }
      this.lbox(o, 'glass', 8.75, 1.4, 1.5, 0.05, 2.2, 1.2, '#ffffff');
    } else if (type === 'jewelry') {
      for (const [lx, lz] of [[-6, 2.5], [-6, 5], [6, 2.5], [6, 5], [0, 4.5]]) {
        this.lbox(o, 'plain', lx, 0.45, lz, 2.4, 0.9, 1.0, '#1a1a1a', true);
        this.lbox(o, 'glass', lx, 1.1, lz, 2.4, 0.4, 1.0, '#ffffff');
        for (let k = 0; k < 4; k++) this.lbox(o, 'light', lx - 0.8 + k * 0.55, 0.96, lz, 0.18, 0.06, 0.18, k % 2 ? '#ffd34d' : '#bfefff');
      }
      this.lbox(o, 'plain', 0, 2.2, -1.95, 6, 1.2, 0.05, '#4a2f5a');
    } else if (type === 'weapons') {
      for (const s of [-1, 1]) {
        this.lbox(o, 'plain', s * 8.75, 2.0, 2.5, 0.1, 2.4, 6, '#5a4632');
        for (let k = 0; k < 5; k++) {
          this.lbox(o, 'plain', s * 8.65, 1.3 + (k % 3) * 0.6, 0.5 + k * 1.0, 0.08, 0.14, 0.95, '#1b1d20');
          this.lbox(o, 'plain', s * 8.65, 1.2 + (k % 3) * 0.6, 0.3 + k * 1.0, 0.08, 0.2, 0.1, '#1b1d20');
        }
      }
      this.lbox(o, 'plain', 0, 0.5, 3.5, 4, 1.0, 1.0, '#2b2f36', true);
      this.lbox(o, 'glass', 0, 1.15, 3.5, 4, 0.3, 1.0, '#ffffff');
      this.lcyl(o, 'plain', 0, 2.6, -1.95, 0.8, 0.04, '#e74c3c');
    } else if (type === 'cardealer' || type === 'motodealer') {
      this.lbox(o, 'plain', 4, 0.75, 3, 1.6, 0.05, 0.8, '#ffffff', true);
      const v = buildVehicle(type === 'cardealer' ? 'sport' : 'sportbike', type === 'cardealer' ? '#c0392b' : '#2980b9');
      const p = S.toWorld(o, -3.5, 3.5);
      v.position.set(p.x, T + 0.06, p.z); v.rotation.y = o.theta + 0.6;
      this.bake(v);
      this.lcoll(o, -3.5, 3.5, type === 'cardealer' ? 3.8 : 1.4, type === 'cardealer' ? 3.8 : 1.4);
    }
  }

  buildDealerLot(b) {
    const d = L.dealers[b.kind === 'dealer' ? (L.shops.find(s => s.block === b.key) || {}).type : ''];
    if (!d) return;
    const models = d === L.dealers.cardealer ? ['sedan', 'pickup', 'suv', 'sport', 'supercar'] : ['scooter', 'sportbike', 'cruiser', 'scooter', 'sportbike'];
    d.lot.forEach((p, k) => {
      const v = buildVehicle(models[k], S.PALETTES.car[(k * 3 + 2) % S.PALETTES.car.length]);
      v.position.set(p.x, T, p.z); v.rotation.y = d.theta;
      this.bake(v);
      this.colliders.circle(p.x, p.z, models[k] === 'scooter' || models[k] === 'sportbike' || models[k] === 'cruiser' ? 0.8 : 1.6);
    });
    const o = { x: b.x, z: b.z, theta: b.theta };
    this.lbox(o, 'plain', 0, 0.01, -6, 46, 0.03, 10, '#3d4148');
  }

  buildPolice(b) {
    const P = L.police, o = { x: P.x, z: P.z, theta: P.theta };
    this.lbox(o, 'facade', 0, 5, 0, 32, 10, 14, '#c9d2dc', true);
    this.lbox(o, 'plain', 0, 1.6, 7.05, 6, 3.2, 0.1, '#1f3a5f');
    this.lbox(o, 'plain', 0, 9.2, 7.05, 32, 0.6, 0.12, '#1f5fbf');
    this.lbox(o, 'roof', 0, 10.25, 0, 32.4, 0.5, 14.4, '#5f6670');
    this.sign(o, 0, 7.6, 7.12, 12, 1.6, 'قسم الشرطة', '👮', '#1f4f9f');
    // السجن: سور عالي حوالين الحوش
    const J = P.jail, jo = { x: J.x, z: J.z, theta: J.theta };
    this.lbox(jo, 'plain', 0, 0.02, 0, J.w, 0.04, J.d, '#7c7c78');
    for (const [lx, lz, sx, sz] of [[0, J.d / 2, J.w, 0.5], [0, -J.d / 2, J.w, 0.5], [J.w / 2, 0, 0.5, J.d], [-J.w / 2, 0, 0.5, J.d]]) this.lbox(jo, 'plain', lx, 2.25, lz, sx, 4.5, sz, '#6b6f75', true);
    for (let k = -J.w / 2 + 1; k < J.w / 2; k += 0.6) this.lbox(jo, 'plain', k, 4.9, -J.d / 2, 0.06, 0.8, 0.06, '#333333');
    for (let k = 0; k < 4; k++) {
      const lx = -J.w / 2 + 3.25 + k * 6.5;
      this.lbox(jo, 'plain', lx, 0.45, -J.d / 2 + 1.2, 2, 0.15, 0.9, '#8a7a66');
      for (let m = -1.4; m <= 1.4; m += 0.35) this.lbox(jo, 'plain', lx + m, 1.5, -J.d / 2 + 3, 0.05, 3, 0.05, '#2a2a2a');
    }
    this.sign(jo, 0, 5.4, J.d / 2 + 0.3, 6, 1, 'السجن', '⛓️', '#444444');
    const car = buildVehicle('suv', '#f4f6f8'); const cp = S.toWorld(o, 12, 11);
    car.position.set(cp.x, T, cp.z); car.rotation.y = o.theta + Math.PI / 2; this.bake(car); this.colliders.circle(cp.x, cp.z, 1.6);
    this.lbox(o, 'light', 12, 2.3, 11, 0.9, 0.12, 0.25, '#3a6cff');
  }

  buildHospital() {
    const H = L.hospital, o = { x: H.x, z: H.z, theta: H.theta };
    this.lbox(o, 'facade', 0, 7, 0, 40, 14, 20, '#eef0f2', true);
    this.lbox(o, 'plain', 0, 1.7, 10.05, 8, 3.4, 0.1, '#7fd3ff');
    this.lbox(o, 'roof', 0, 14.25, 0, 40.4, 0.5, 20.4, '#8a8f96');
    this.sign(o, 0, 11, 10.12, 14, 1.8, 'المستشفى', '🏥', '#d63031');
    this.lbox(o, 'light', 0, 12.9, 10.1, 3, 0.8, 0.12, '#ff3b3b');
    this.lbox(o, 'light', 0, 12.9, 10.1, 0.8, 3, 0.12, '#ff3b3b');
    const amb = buildVehicle('suv', '#ffffff'); const p = S.toWorld(o, 13, 15);
    amb.position.set(p.x, T, p.z); amb.rotation.y = o.theta + Math.PI / 2; this.bake(amb); this.colliders.circle(p.x, p.z, 1.6);
  }

  buildGas(b) {
    const g = L.gas.find(x => Math.abs(x.x - S.toWorld({ x: b.x, z: b.z, theta: b.theta }, 0, 9).x) < 1);
    if (!g) return;
    const o = { x: g.x, z: g.z, theta: g.theta };
    this.lbox(o, 'plain', 0, 0.02, 0, g.w, 0.04, g.d, '#55585e');
    this.lbox(o, 'roof', 0, 5.3, 0, g.w, 0.5, g.d, '#f4f4f4');
    this.lbox(o, 'plain', 0, 5.0, 0, g.w + 0.1, 0.3, g.d + 0.1, '#e1b12c');
    this.lbox(o, 'light', 0, 5.04, 0, g.w - 2, 0.04, g.d - 2, '#ffffff');
    for (const lx of [-g.w / 2 + 1, g.w / 2 - 1]) for (const lz of [-g.d / 2 + 1, g.d / 2 - 1]) this.lbox(o, 'plain', lx, 2.5, lz, 0.4, 5, 0.4, '#dcdcdc', true);
    for (const lx of [-6, 6]) for (const lz of [-2.2, 2.2]) {
      this.lbox(o, 'plain', lx, 0.75, lz, 0.9, 1.5, 0.6, '#c0392b', true);
      this.lbox(o, 'light', lx, 1.15, lz + 0.31, 0.6, 0.35, 0.02, '#9be7ff');
    }
    this.sign(o, 0, 6.2, g.d / 2 + 0.05, 8, 1.1, 'بنزينة', '⛽', '#e1b12c');
    this.interact(o, 0, 0, 9, { kind: 'refuel', gas: g.id });
  }

  // ---------- البيوت ----------
  buildHouse(h) {
    const o = h, W = HT.W, D = HT.D, H = HT.H, t = 0.25;
    const r = S.rngFrom(h.index * 101 + 7);
    const wallC = ['#f2e3c6', '#e8c8a0', '#d9e4ec', '#f4d6d6', '#e0ecd5', '#f7f0e1', '#d8cbbb', '#c9d8e8'][Math.floor(r() * 8)];
    const roofC = ['#a63d2f', '#7b4b3a', '#3f5e78', '#5b6b3d', '#8a3b52', '#b5562e'][Math.floor(r() * 6)];
    const inner = '#f6f1e7';
    this.lbox(o, 'plain', 0, 0.02, 0, W + 0.4, 0.05, D + 0.4, '#9b958a');
    this.lbox(o, 'plain', 0, 0.045, 0, W - 0.3, 0.02, D - 0.3, '#a0703a');
    const dW = HT.doorW / 2;
    // كل حيطة ليها وش من جوه بلون فاتح
    const wallSeg = (lx, lz, sx, sz, ix, iz) => {
      this.lbox(o, 'plain', lx, H / 2, lz, sx, H, sz, wallC, true);
      this.lbox(o, 'plain', lx + ix * 0.14, H / 2, lz + iz * 0.14, ix ? 0.02 : sx, H - 0.04, iz ? 0.02 : sz, inner);
    };
    wallSeg((-W / 2 - dW) / 2, D / 2, W / 2 - dW, t, 0, -1);
    wallSeg((W / 2 + dW) / 2, D / 2, W / 2 - dW, t, 0, -1);
    this.lbox(o, 'plain', 0, H - 0.4, D / 2, HT.doorW, 0.8, t, wallC);
    wallSeg(0, -D / 2, W, t, 0, 1);
    wallSeg(-W / 2, 0, t, D - 0.3, 1, 0);
    wallSeg(W / 2, 0, t, D - 0.3, -1, 0);
    // شبابيك (إزاز من بره)
    for (const lx of [-3.3, 3.3]) this.lbox(o, 'glass', lx, 1.5, D / 2 + 0.14, 1.4, 1.2, 0.04, '#ffffff');
    for (const s of [-1, 1]) this.lbox(o, 'glass', s * (W / 2 + 0.14), 1.5, 0, 0.04, 1.2, 1.6, '#ffffff');
    this.lbox(o, 'glass', 0, 1.5, -D / 2 - 0.14, 2, 1.2, 0.04, '#ffffff');
    // سقف جملون
    const rw = S.toWorld(o, 0, 0);
    this.addT('roof', TPRISM(), rw.x, T + H, rw.z, W + 0.9, 2.0, D + 0.9, roofC, o.theta);
    this.lbox(o, 'roof', 0, H - 0.04, 0, W - 0.3, 0.08, D - 0.3, '#f3efe6');
    this.lbox(o, 'roof', W / 4, H + 1.5, -D / 5, 0.6, 1.6, 0.6, '#8d7b6a');
    // درجة قدام الباب + نور
    this.lbox(o, 'plain', 0, 0.03, D / 2 + 0.6, 2.2, 0.06, 1.0, '#9b958a');
    this.lbox(o, 'light', 1.2, 2.2, D / 2 + 0.16, 0.18, 0.25, 0.1, '#ffe2a0');
    // خزنة البيت
    this.lbox(o, 'plain', HT.safe.x, 0.7, HT.safe.z - 0.1, 0.8, 0.9, 0.7, '#3d4247', true);
    this.lbox(o, 'plain', HT.safe.x, 0.8, HT.safe.z + 0.26, 0.1, 0.1, 0.04, '#d4af37');
    // رقم البيت
    this.interiors.push({ kind: 'house', index: h.index, obj: o, hw: W / 2, hd: D / 2 });
    // collider للباب (بيتشال لما الباب يتفتح)
    const dc = this.lcoll(o, 0, D / 2, HT.doorW, 0.3);
    this.houseDoors.set(h.index, { coll: dc, angle: 0, target: 0, open: false });
    this.interact(o, 0, D / 2 + 0.9, 2.0, { kind: 'door', house: h.index });
    this.interact(o, 0, D / 2 - 1.0, 1.6, { kind: 'door', house: h.index, inside: true });
    this.interact(o, HT.safe.x, HT.safe.z + 0.8, 1.6, { kind: 'housesafe', house: h.index });
  }

  buildDoorsInstanced() {
    const geo = new THREE.BoxGeometry(HT.doorW, 2.3, 0.08);
    geo.translate(HT.doorW / 2, 1.15, 0);
    this.doorMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#6b4428', roughness: 0.7 }), L.houses.length);
    this.doorMesh.castShadow = this.q.shadows;
    for (const h of L.houses) this.setDoorMatrix(h.index, 0);
    this.doorMesh.instanceMatrix.needsUpdate = true;
    if (this.doorMesh.computeBoundingSphere) this.doorMesh.computeBoundingSphere();
    this.scene.add(this.doorMesh);
  }
  setDoorMatrix(idx, angle) {
    const h = L.houses[idx];
    const p = S.toWorld(h, -HT.doorW / 2, HT.D / 2);
    this.dummy.position.set(p.x, T + 0.04, p.z);
    this.dummy.rotation.set(0, h.theta + angle, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.doorMesh.setMatrixAt(idx, this.dummy.matrix);
  }
  setDoor(idx, open) {
    const d = this.houseDoors.get(idx);
    if (!d) return;
    d.open = open; d.target = open ? -1.6 : 0;
    if (d.coll) d.coll.off = open;
  }

  // ---------- عمدان النور والشجر ----------
  buildLampsAndTrees() {
    const n = this.lampSpots.length;
    const metal = new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.45, metalness: 0.7 });
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 6, 8).translate(0, 3, 0), metal, n);
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 1.6).translate(0, 5.95, 0.75), metal, n);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.12, 0.7).translate(0, 5.9, 1.5), this.world.lampMat, n);
    this.lampSpots.forEach(([x, z], i) => {
      // العمود بيبص على الشارع
      const P = S.CITY.PITCH, bx = Math.round(x / P) * P, bz = Math.round(z / P) * P;
      const lx = x - bx, lz = z - bz;
      const ry = Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? Math.PI / 2 : -Math.PI / 2) : (lz > 0 ? 0 : Math.PI);
      this.dummy.position.set(x, T, z); this.dummy.rotation.set(0, ry, 0); this.dummy.scale.set(1, 1, 1); this.dummy.updateMatrix();
      pole.setMatrixAt(i, this.dummy.matrix); arm.setMatrixAt(i, this.dummy.matrix); head.setMatrixAt(i, this.dummy.matrix);
      this.colliders.circle(x, z, 0.2);
    });
    for (const m of [pole, arm, head]) { m.instanceMatrix.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere(); m.castShadow = this.q.shadows; this.scene.add(m); }

    // شجر بأكتر من كتلة ورق عشان يبان طبيعي
    const tn = this.treeSpots.length;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.22, 3.0, 7).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.95 }), tn);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, flatShading: true });
    const blob = (r, x, y, z, seed) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const p = g.attributes.position, R = S.rngFrom(seed);
      for (let k = 0; k < p.count; k++) { const f = 0.85 + R() * 0.3; p.setXYZ(k, p.getX(k) * f + x, p.getY(k) * f * 0.9 + y, p.getZ(k) * f + z); }
      g.computeVertexNormals();
      return new THREE.InstancedMesh(g, leafMat, tn);
    };
    const leaves = [blob(1.45, 0, 3.6, 0, 1), blob(1.05, 0.9, 3.1, 0.3, 2), blob(1.0, -0.7, 3.3, -0.6, 3), blob(0.9, 0.1, 4.6, -0.2, 4)];
    const col = new THREE.Color();
    this.treeSpots.forEach(([x, z, s], i) => {
      this.dummy.position.set(x, T, z); this.dummy.rotation.set(0, i * 1.7, 0); this.dummy.scale.setScalar(s); this.dummy.updateMatrix();
      trunk.setMatrixAt(i, this.dummy.matrix);
      col.setHSL(0.24 + S.hash2(i, 3) * 0.08, 0.45 + S.hash2(i, 5) * 0.2, 0.22 + S.hash2(i, 7) * 0.1);
      leaves.forEach((l, k) => { l.setMatrixAt(i, this.dummy.matrix); l.setColorAt(i, col.clone().offsetHSL(0, 0, (k - 1.5) * 0.02)); });
    });
    for (const m of [trunk, ...leaves]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere(); m.castShadow = this.q.shadows; this.scene.add(m); }

    // تكييفات على الواجهات
    if (this.acSpots.length) {
      const ac = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.55, 0.45), new THREE.MeshStandardMaterial({ color: '#d7d9db', roughness: 0.6, metalness: 0.2 }), this.acSpots.length);
      const grill = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 14).rotateX(Math.PI / 2).translate(0.15, 0, 0.23), new THREE.MeshStandardMaterial({ color: '#555a5e', roughness: 0.7 }), this.acSpots.length);
      this.acSpots.forEach(([x, y, z, ry], i) => {
        this.dummy.position.set(x, y, z); this.dummy.rotation.set(0, ry, 0); this.dummy.scale.set(1, 1, 1); this.dummy.updateMatrix();
        ac.setMatrixAt(i, this.dummy.matrix); grill.setMatrixAt(i, this.dummy.matrix);
      });
      for (const m of [ac, grill]) { m.instanceMatrix.needsUpdate = true; if (m.computeBoundingSphere) m.computeBoundingSphere(); m.castShadow = this.q.shadows; this.scene.add(m); }
    }
  }

  // ---------- خريطة المدينة (للخريطة الصغيرة والكبيرة) ----------
  buildMapCanvas() {
    const HALF = S.CITY.HALF + 5, N = 1024, k = N / (HALF * 2);
    const c = document.createElement('canvas'); c.width = N; c.height = N;
    const ctx = c.getContext('2d');
    const X = (x) => (x + HALF) * k;
    ctx.fillStyle = '#3a3d44'; ctx.fillRect(X(-S.CITY.HALF), X(-S.CITY.HALF), S.CITY.HALF * 2 * k, S.CITY.HALF * 2 * k);
    const fill = (x, z, w, d, color, theta) => {
      ctx.save(); ctx.translate(X(x), X(z)); ctx.rotate(-(theta || 0)); ctx.fillStyle = color; ctx.fillRect(-w / 2 * k, -d / 2 * k, w * k, d * k); ctx.restore();
    };
    for (const b of L.blocks) {
      const col = { plaza: '#d8ccb2', park: '#5d9a3c', houses: '#7aa553', police: '#9fa6b0', hospital: '#e8e8e8' }[b.kind] || '#b3aea4';
      fill(b.x, b.z, 50, 50, col);
    }
    for (const b of L.buildings) fill(b.x, b.z, b.w, b.d, '#6e7884');
    for (const h of L.houses) fill(h.x, h.z, HT.W, HT.D, '#a35a3c', h.theta);
    for (const s of L.shops) fill(s.x, s.z, ST.W, ST.D, S.SHOP_TYPES[s.type].color, s.theta);
    fill(L.police.x, L.police.z, 32, 14, '#1f4f9f', L.police.theta);
    fill(L.police.jail.x, L.police.jail.z, 26, 18, '#555555', L.police.theta);
    fill(L.hospital.x, L.hospital.z, 40, 20, '#ffffff', L.hospital.theta);
    ctx.fillStyle = '#4aa3df'; ctx.beginPath(); ctx.arc(X(0), X(0), 3.6 * k, 0, Math.PI * 2); ctx.fill();
    this.mapCanvas = c;
    this.mapHalf = HALF;
  }

  // ---------- كل فريم ----------
  update(dt, night, playerPos) {
    this.uNight.value = night;
    this.mats.light.emissiveIntensity = 0.3 + night * 2.2;
    if (this.storeSignMat) this.storeSignMat.emissiveIntensity = 0.15 + night * 1.1;
    const cyc = (performance.now() / 1000) % 24;
    this.setTrafficPhase(cyc < 10 ? 0 : cyc < 12 ? 1 : cyc < 22 ? 2 : 3);
    if (this.signs) for (const s of this.signs) s.material.emissiveIntensity = 0.25 + night * 0.9;
    // أبواب البيوت
    let dirty = false;
    for (const [idx, d] of this.houseDoors) {
      if (Math.abs(d.angle - d.target) > 0.001) {
        d.angle += (d.target - d.angle) * Math.min(1, dt * 6);
        if (Math.abs(d.angle - d.target) < 0.01) d.angle = d.target;
        this.setDoorMatrix(idx, d.angle); dirty = true;
      }
    }
    if (dirty) this.doorMesh.instanceMatrix.needsUpdate = true;
    // خزنات المحلات
    for (const ref of this.shopRefs.values()) {
      const target = ref.safeOpenT > 0 ? -1.7 : 0;
      if (ref.safeOpenT > 0) ref.safeOpenT -= dt;
      ref.safeDoor.rotation.y = ref.def.theta + (ref.safeDoor.userData.a = (ref.safeDoor.userData.a || 0) + (target - (ref.safeDoor.userData.a || 0)) * Math.min(1, dt * 3));
      if (ref.note) ref.note.rotation.y += dt * 0.5;
    }
    // الكاشير (بيتحرك بس لو قريب)
    for (const c of this.cashiers) {
      const near = Math.hypot(c.char.root.position.x - playerPos.x, c.char.root.position.z - playerPos.z) < 70;
      c.char.root.visible = near;
      if (near) c.char.update(dt, c.anim, 0);
    }
  }

  setShopState(id, robbing, safeOpen) {
    const c = this.cashiers.find(x => x.shop === id);
    if (c) c.anim = robbing ? 'handsup' : 'idle';
    const ref = this.shopRefs.get(id);
    if (ref && safeOpen) ref.safeOpenT = 120;
  }

  // ورقة الكود اللي مستخبية (بتبان للحرامي بس)
  showNote(id, idx) {
    const ref = this.shopRefs.get(id);
    if (!ref) return null;
    this.hideNote(id);
    const n = ST.notes[idx];
    const tex = canvasTex(128, 96, (ctx, w, h) => {
      ctx.fillStyle = '#fffbe6'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9ab'; for (let y = 20; y < h; y += 16) { ctx.beginPath(); ctx.moveTo(6, y); ctx.lineTo(w - 6, y); ctx.stroke(); }
      ctx.fillStyle = '#c0392b'; ctx.font = 'bold 34px Arial'; ctx.textAlign = 'center'; ctx.fillText('? ? ? ?', w / 2, 60);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, emissive: '#fff6cc', emissiveIntensity: 0.4 }));
    const p = S.toWorld(ref.def, n[0], n[1]);
    m.position.set(p.x, T + n[2] + 0.02, p.z);
    m.rotation.x = -Math.PI / 2 + 0.25;
    this.scene.add(m);
    ref.note = m;
    return { x: p.x, z: p.z };
  }
  hideNote(id) {
    const ref = this.shopRefs.get(id);
    if (ref && ref.note) { this.scene.remove(ref.note); ref.note = null; }
  }

  setRoofsVisible(v) { for (const m of this.roofMeshes) m.visible = v; }

  // جوه أنهي مبنى؟
  interiorAt(x, z) {
    for (const it of this.interiors) {
      if (Math.abs(x - it.obj.x) > 12 || Math.abs(z - it.obj.z) > 12) continue;
      const l = S.toLocal(it.obj, x, z);
      if (Math.abs(l.x) < it.hw && Math.abs(l.z) < it.hd) return it;
    }
    return null;
  }
}
