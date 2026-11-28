// الشخصية 3D: جسم بشري بنسب واقعية + وش بتفاصيل + شعر + لبس 3D بخامات قماش + أنيميشن
// لو فيه موديل بشري حقيقي (glb بحركات) في assets/manifest.json بيتستخدم بداله
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './graphics.js';
import { headArrays, faceLandmarks, HEAD_R, hairArrays } from './humanshape.js';

const S = window.SHARED;

// ======================= الخامات =======================
const matCache = new Map();
function cached(key, make) { let m = matCache.get(key); if (!m) { m = make(); matCache.set(key, m); } return m; }
function mat(color, rough = 0.75, metal = 0) { return cached(color + '|' + rough + '|' + metal, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })); }
function lighter(hex, f) { const c = new THREE.Color(hex); c.lerp(new THREE.Color('#ffffff'), f); return c; }
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }
// قماش: فيه لمعة خفيفة (sheen) زي القماش الحقيقي
function fabric(color, opts = {}) {
  const key = 'fab|' + color + '|' + (opts.map ? opts.map.uuid : '') + '|' + (opts.rough || 0.85) + (opts.side || 0);
  return cached(key, () => {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: opts.rough || 0.85, sheen: 0.35, sheenRoughness: 0.8, sheenColor: lighter(color, 0.12), map: opts.map || null, side: opts.side || THREE.FrontSide });
    if (opts.clearcoat) { m.clearcoat = opts.clearcoat; m.clearcoatRoughness = 0.4; }
    m.color.multiplyScalar(0.78);
    return m;
  });
}
const SKIN_K = 0.84;
function skinMat(color) { return cached('skin|' + color, () => { const m = new THREE.MeshPhysicalMaterial({ color, map: skinTex(), roughness: 0.55, sheen: 0.22, sheenColor: lighter(color, 0.25), sheenRoughness: 0.6 }); m.color.multiplyScalar(SKIN_K); return m; }); }
function hairMat(color) { return cached('hair|' + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, sheen: 0.3, sheenColor: lighter(color, 0.15), sheenRoughness: 0.4 })); }
const fadedCache = new Map();
function faded(m) {
  let f = fadedCache.get(m);
  if (!f) { f = m.clone(); f.transparent = true; f.opacity = 0.32; f.depthWrite = false; fadedCache.set(m, f); }
  return f;
}

// نقوش القماش (مموه، ورد، كاروهات، جينز، تريكو)
const patCache = new Map();
function pattern(kind, color) {
  const key = kind + color;
  if (patCache.has(key)) return patCache.get(key);
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  const R = S.rngFrom(kind.length * 99 + 7);
  if (kind === 'camo') {
    x.fillStyle = '#6b6b3a'; x.fillRect(0, 0, 128, 128);
    for (const col of ['#4a4a26', '#8a7b4f', '#2f3320', '#5d6b3a']) for (let i = 0; i < 14; i++) {
      x.fillStyle = col; x.beginPath(); x.ellipse(R() * 128, R() * 128, 6 + R() * 14, 4 + R() * 9, R() * 3, 0, Math.PI * 2); x.fill();
    }
  } else if (kind === 'floral') {
    x.fillStyle = '#f7f1ea'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 26; i++) {
      const px = R() * 128, py = R() * 128, col = ['#e74c3c', '#e84393', '#c0392b', '#ff7f7f'][Math.floor(R() * 4)];
      x.fillStyle = '#5f9a3c'; x.beginPath(); x.ellipse(px + 5, py + 3, 4, 2, 0.5, 0, Math.PI * 2); x.fill();
      x.fillStyle = col; for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(px + Math.cos(k * 1.26) * 3, py + Math.sin(k * 1.26) * 3, 2.6, 0, Math.PI * 2); x.fill(); }
      x.fillStyle = '#ffd34d'; x.beginPath(); x.arc(px, py, 1.4, 0, Math.PI * 2); x.fill();
    }
  } else if (kind === 'plaid') {
    x.fillStyle = color; x.fillRect(0, 0, 128, 128);
    x.globalAlpha = 0.35; x.fillStyle = '#ffffff';
    for (let i = 0; i < 128; i += 32) { x.fillRect(i, 0, 8, 128); x.fillRect(0, i, 128, 8); }
    x.globalAlpha = 0.3; x.fillStyle = '#000000';
    for (let i = 16; i < 128; i += 32) { x.fillRect(i, 0, 3, 128); x.fillRect(0, i, 128, 3); }
  } else if (kind === 'twill') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 1.2;
    for (let i = -128; i < 128; i += 4) { x.beginPath(); x.moveTo(i, 128); x.lineTo(i + 128, 0); x.stroke(); }
    for (let i = 0; i < 500; i++) { const v = 215 + R() * 40; x.fillStyle = `rgba(${v},${v},${v},0.5)`; x.fillRect(R() * 128, R() * 128, 2, 1); }
  } else { // denim / knit: نسيج رمادي بيتضرب في لون القطعة
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) for (let i = 0; i < 128; i += 2) {
      const v = kind === 'knit' ? 222 + R() * 26 + (i % 4 === 0 ? -14 : 0) : 190 + R() * 60 + ((i + y) % 4 === 0 ? -30 : 0);
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, y, 2, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(kind === 'floral' ? 3 : kind === 'camo' ? 4 : 2, kind === 'floral' ? 2 : kind === 'camo' ? 4 : 2);
  patCache.set(key, t);
  return t;
}

// ======================= الأشكال =======================
// طرف (دراع/رجل) مدبب بأطراف ناعمة: بيبدأ من y=0 ونازل لـ -len
const geoCache = new Map();
function limb(len, r0, r1, seg = 14) {
  const key = 'limb' + len + r0 + r1 + seg;
  if (geoCache.has(key)) return geoCache.get(key);
  const pts = [];
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r1), -len + Math.sin(a) * r1)); }
  for (let i = 1; i <= 4; i++) { const t = i / 5; pts.push(new THREE.Vector2(r1 + (r0 - r1) * t, -len + len * t)); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) * r0), Math.sin(a) * r0)); }
  const g = new THREE.LatheGeometry(pts, seg);
  geoCache.set(key, g);
  return g;
}
function torsoGeo(female, grow = 0) {
  const key = 'torso' + female + grow;
  if (geoCache.has(key)) return geoCache.get(key);
  const prof = female
    ? [[0, -0.07], [0.145, -0.06], [0.158, 0.0], [0.145, 0.1], [0.125, 0.19], [0.14, 0.28], [0.16, 0.36], [0.158, 0.43], [0.15, 0.49], [0.09, 0.56], [0.05, 0.6]]
    : [[0, -0.07], [0.14, -0.06], [0.15, 0.02], [0.142, 0.12], [0.138, 0.2], [0.152, 0.3], [0.168, 0.4], [0.172, 0.46], [0.15, 0.52], [0.09, 0.57], [0.055, 0.6]];
  if (grow > 0) prof[0] = [0, -0.09];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r === 0 ? 0.0001 : r + grow + hemFlare(y, grow), y + (y > 0.55 ? grow * 0.4 : 0)));
  const g = new THREE.LatheGeometry(pts, 24);
  geoCache.set(key, g);
  return g;
}
const U = {};
function geos() {
  if (U.ready) return U;
  Object.assign(U, {
    ready: true,
    sphere: new THREE.SphereGeometry(1, 20, 14),
    sphereLo: new THREE.SphereGeometry(1, 12, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
    cylOpen: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true),
    cone: new THREE.ConeGeometry(1, 1, 10),
    torus: new THREE.TorusGeometry(1, 0.12, 8, 24),
    pelvis: new THREE.SphereGeometry(0.15, 20, 14),
    neck: new THREE.CylinderGeometry(0.062, 0.07, 0.14, 16),
    hairCap: new THREE.SphereGeometry(0.128, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capTop: new THREE.SphereGeometry(0.135, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    capBrim: new THREE.CylinderGeometry(0.105, 0.105, 0.012, 20, 1, false, -Math.PI / 2, Math.PI),
    band: new THREE.TorusGeometry(0.138, 0.013, 8, 24, Math.PI),
    hood: new THREE.TorusGeometry(0.11, 0.045, 10, 22),
    skirt: new THREE.CylinderGeometry(0.17, 0.3, 0.34, 32, 1, true),
    dress: new THREE.CylinderGeometry(0.16, 0.34, 0.56, 32, 1, true),
    coatTail: new THREE.CylinderGeometry(0.19, 0.27, 0.55, 22, 1, true, -Math.PI * 0.92, Math.PI * 1.84),
    shortSleeve: new THREE.CylinderGeometry(0.068, 0.062, 0.16, 16, 1, true),
    cuff: new THREE.TorusGeometry(0.05, 0.013, 6, 16),
    lens: new THREE.TorusGeometry(0.026, 0.005, 8, 18),
    chain: new THREE.TorusGeometry(0.1, 0.007, 6, 28),
    dome: new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    ring: new THREE.TorusGeometry(1, 0.22, 10, 30),
    halfRing: new THREE.TorusGeometry(1, 0.22, 8, 18, Math.PI),
    eyeball: new THREE.SphereGeometry(1, 20, 14),
    lidTop: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    lidBot: new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    lash: new THREE.TorusGeometry(1, 0.07, 4, 16, Math.PI),
    brow: new THREE.TorusGeometry(1, 0.12, 6, 14, 1.3),
    helix: new THREE.TorusGeometry(1, 0.26, 8, 22, Math.PI * 1.65),
    hairTop: new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, 1.55),
    bob: new THREE.SphereGeometry(1, 44, 18, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.22, Math.PI * 0.58),
    bangs: new THREE.SphereGeometry(1, 26, 10, Math.PI / 2 - 1.05, 1.75, Math.PI * 0.06, Math.PI * 0.3),
    curvedBrim: new THREE.CylinderGeometry(0.105, 0.105, 0.01, 22, 1, false, -Math.PI / 2, Math.PI),
    nail: new THREE.SphereGeometry(1, 10, 6),
  });
  U.lash.rotateX(Math.PI / 2);
  U.brow.rotateZ(Math.PI / 2 - 0.65);
  U.helix.rotateY(-Math.PI / 2);
  // غطا الشعر: مايل لورا (خط الشعر فوق الجبهة) ومرفوع حوالين الودان
  U.hairTop.rotateX(-0.55);
  { const p = U.hairTop.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const e = Math.max(0, Math.min(1, (Math.abs(x) - 0.6) / 0.3)) * Math.max(0, Math.min(1, (0.55 - Math.abs(z + 0.05)) / 0.4)); p.setXYZ(i, x, y + e * Math.max(0, 0.32 - y) * 0.85, z); } U.hairTop.computeVertexNormals(); }
  // الكاب: الطرطوشة مقوسة
  { const p = U.curvedBrim.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x, p.getY(i) - 2.4 * x * x, p.getZ(i)); } U.curvedBrim.computeVertexNormals(); }
  // البوب: بيقفل لجوه تحت ومنفوخ شوية عند الفك
  { const p = U.bob.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.06 * Math.max(0, Math.min(1, (0.2 - y) / 0.6)) - 0.12 * Math.max(0, Math.min(1, (-0.62 - y) / 0.2)); p.setXYZ(i, x * k, y, z * k); } U.bob.computeVertexNormals(); }
  U.skirt.translate(0, -0.17, 0);
  U.dress.translate(0, -0.28, 0);
  U.coatTail.translate(0, -0.27, 0);
  // تنورة بكسرات
  const pl = new THREE.CylinderGeometry(0.17, 0.29, 0.34, 48, 1, true);
  const p = pl.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + (Math.sin(a * 24) > 0 ? 0.035 : -0.01) * (0.5 - p.getY(i) / 0.34);
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  pl.computeVertexNormals(); pl.translate(0, -0.17, 0);
  U.pleated = pl;
  return U;
}

// ======================= تفاصيل الجسم الواقعي =======================
// خامات إضافية: بشرة بملمس، شعر بخصل، جلد طبيعي، ريب مقلم
function canvasTex(key, size, draw, rep = [1, 1], color = true) {
  if (patCache.has(key)) return patCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  patCache.set(key, t);
  return t;
}
function skinTex() {
  return canvasTex('skin', 128, (x, n) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, n, n);
    const R = S.rngFrom(31);
    for (let i = 0; i < 900; i++) { const v = 236 + Math.floor(R() * 19); x.fillStyle = `rgb(${v},${v - 3},${v - 4})`; x.fillRect(R() * n, R() * n, 1 + R() * 2, 1 + R() * 2); }
  }, [3, 3]);
}
function hairTex() {
  return canvasTex('hairstrand', 128, (x, n) => {
    x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, n, n);
    const R = S.rngFrom(77);
    for (let i = 0; i < 420; i++) {
      const v = 150 + Math.floor(R() * 105); x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 0.6 + R() * 1.2;
      const px = R() * n; x.beginPath(); x.moveTo(px, 0); x.quadraticCurveTo(px + (R() - 0.5) * 10, n / 2, px + (R() - 0.5) * 6, n); x.stroke();
    }
  }, [6, 1]);
}
function leatherRough() {
  return canvasTex('leatherR', 128, (x, n) => {
    x.fillStyle = 'rgb(95,95,95)'; x.fillRect(0, 0, n, n);
    const R = S.rngFrom(55);
    for (let i = 0; i < 1400; i++) { const v = 70 + Math.floor(R() * 90); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(R() * n, R() * n, 1 + R() * 2, 1); }
    x.strokeStyle = 'rgb(150,150,150)'; x.lineWidth = 1;
    for (let i = 0; i < 26; i++) { const px = R() * n, py = R() * n; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + 8, py + (R() - 0.5) * 6, px + 14 + R() * 10, py + (R() - 0.5) * 4); x.stroke(); }
  }, [3, 3], false);
}
function ribTex(base, accent) {
  return canvasTex('rib' + base + accent, 64, (x, n) => {
    x.fillStyle = base; x.fillRect(0, 0, n, n);
    if (accent) { x.fillStyle = accent; x.fillRect(0, n * 0.3, n, n * 0.1); x.fillRect(0, n * 0.55, n, n * 0.1); }
    x.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < n; i += 4) x.fillRect(i, 0, 1.5, n);
  }, [8, 1]);
}
function leatherMat(color, side) {
  return cached('leather|' + color + (side || 0), () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, roughnessMap: leatherRough(), clearcoat: 0.12, clearcoatRoughness: 0.55, sheen: 0.3, sheenColor: lighter(color, 0.3), side: side || THREE.FrontSide }));
}
function hairMat2(color, side) {
  return cached('hair2|' + color + (side || 0), () => new THREE.MeshPhysicalMaterial({ color, map: hairTex(), roughness: 0.62, sheen: 0.3, sheenColor: lighter(color, 0.18), sheenRoughness: 0.35, side: side || THREE.FrontSide }));
}
function lipColor(skin, female) { const c = new THREE.Color(skin); c.lerp(new THREE.Color(female ? '#b03a4c' : '#9a4a44'), female ? 0.62 : 0.38); return '#' + c.getHexString(); }
const lum = (hex) => { const c = new THREE.Color(hex); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; };

// نص قطر الجسم (lathe) عند ارتفاع y
const TORSO_PROF = {
  true: [[0.145, -0.06], [0.158, 0.0], [0.145, 0.1], [0.125, 0.19], [0.14, 0.28], [0.16, 0.36], [0.158, 0.43], [0.15, 0.49], [0.09, 0.56]],
  false: [[0.14, -0.06], [0.15, 0.02], [0.142, 0.12], [0.138, 0.2], [0.152, 0.3], [0.168, 0.4], [0.172, 0.46], [0.15, 0.52], [0.09, 0.57]],
};
const hemFlare = (y, grow) => grow > 0 ? 0.03 * Math.max(0, Math.min(1, (0.1 - y) / 0.16)) : 0;
function torsoR(female, y) {
  const P = TORSO_PROF[!!female];
  if (y <= P[0][1]) return P[0][0];
  for (let i = 1; i < P.length; i++) if (y <= P[i][1]) { const t = (y - P[i - 1][1]) / (P[i][1] - P[i - 1][1]); return P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t; }
  return P[P.length - 1][0];
}
// قطعة مسطحة (جيب، سوستة، خياطة) بتتلف على سطح الجسم: كل نقطة بتاخد عمق السطح عند الـ x والـ y بتوعها
function patchGeo(w, h, d, cx, cy, o) {
  const key = ['patch', w, h, d, cx, cy, o.female, o.grow, o.zs, o.sw, o.back ? 1 : 0].join('|');
  if (geoCache.has(key)) return geoCache.get(key);
  const g = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w / 0.012)), Math.max(1, Math.round(h / 0.03)), 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, y = p.getY(i) + cy, z = p.getZ(i);
    const r = torsoR(o.female, y) + o.grow + hemFlare(y, o.grow), A = r * o.sw, B = r * (o.zs + o.grow * 0.6);
    const e = B * Math.sqrt(Math.max(0.02, 1 - (x / A) ** 2));
    p.setXYZ(i, x, y, (o.back ? -1 : 1) * (e + d / 2 + 0.0015 + z));
  }
  g.computeVertexNormals();
  geoCache.set(key, g);
  return g;
}
// جاكيت مفتوح من قدام (lathe بفتحة)
function jacketGeo(female, grow, gap) {
  const key = 'jacket' + female + grow + gap;
  if (geoCache.has(key)) return geoCache.get(key);
  const P = TORSO_PROF[!!female];
  const pts = [[P[0][0], -0.08], ...P, [0.055, 0.6]].map(([r, y]) => new THREE.Vector2(r + grow + hemFlare(y, grow), y + (y > 0.55 ? grow * 0.4 : 0)));
  const g = new THREE.LatheGeometry(pts, 36, gap, Math.PI * 2 - gap * 2);
  geoCache.set(key, g);
  return g;
}
// الراس المتنحت
function headGeo(female) {
  const key = 'head' + female;
  if (geoCache.has(key)) return geoCache.get(key);
  const A = headArrays(female, 96, 72);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2));
  g.setIndex(A.idx);
  g.computeVertexNormals();
  geoCache.set(key, g);
  return g;
}
// ======================= الوش الحقيقي (صورة متسقطة على الراس) =======================
// معالم الوش في صورة التكستشر (assets/faces/*.png): v لفوق، المسافة بين العينين = 0.25
const FACE = {"male": {"ref": "#be937e", "eyeU": 0.125, "v": {"brow": 0.6649, "eye": 0.6, "nose": 0.4468, "mouth": 0.3403, "chin": 0.1617}}, "female": {"ref": "#c49480", "eyeU": 0.125, "v": {"brow": 0.6687, "eye": 0.6, "nose": 0.4503, "mouth": 0.3516, "chin": 0.1813}}};
const faceTexCache = {};
function faceTex(female) {
  const k = female ? 'female' : 'male';
  if (!faceTexCache[k]) {
    const t = new THREE.TextureLoader().load('assets/faces/' + k + '.png');
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    faceTexCache[k] = t;
  }
  return faceTexCache[k];
}
// خامة الوش: الصورة بتتلون بلون بشرة اللاعب (الأماكن اللي لونها بشرة بس، العين والحواجب بيفضلوا زي ما هما)
function faceMat(skinHex, female) {
  return cached('face|' + skinHex + female, () => {
    const F = FACE[female ? 'female' : 'male'];
    const c = new THREE.Color(skinHex), r = new THREE.Color(F.ref);
    const ratio = new THREE.Vector3(Math.min(1.8, c.r / r.r), Math.min(1.8, c.g / r.g), Math.min(1.8, c.b / r.b)).multiplyScalar(SKIN_K);
    const m = new THREE.MeshPhysicalMaterial({ map: faceTex(female), roughness: 0.55, sheen: 0.22, sheenColor: lighter(skinHex, 0.25), sheenRoughness: 0.6 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSkinRatio = { value: ratio };
      sh.fragmentShader = 'uniform vec3 uSkinRatio;\n' + sh.fragmentShader.replace('#include <map_fragment>',
        '#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n diffuseColor.rgb *= sampledDiffuseColor.rgb * mix( vec3( 1.0 ), uSkinRatio, sampledDiffuseColor.a );\n#endif');
    };
    m.customProgramCacheKey = () => 'faceSkin';
    return m;
  });
}
// الراس بإحداثيات تكستشر مسقطة من قدام: ملامح الصورة بتقع على ملامح الراس بالظبط
function headFaceGeo(female) {
  const key = 'headface' + female;
  if (geoCache.has(key)) return geoCache.get(key);
  const g = headGeo(female).clone();
  const F = FACE[female ? 'female' : 'male'], L = faceLandmarks(female);
  const my = (L.lipTop[1] + L.lipBot[1]) / 2;
  const ys = [L.brow[1], L.eye[1], L.noseTip[1], my, L.chin[1]];
  const vs = [F.v.brow, F.v.eye, F.v.nose, F.v.mouth, F.v.chin];
  const vOf = (y) => {
    if (y >= ys[0]) return vs[0] + (y - ys[0]) * (vs[0] - vs[1]) / (ys[0] - ys[1]);
    for (let i = 1; i < ys.length; i++) if (y >= ys[i]) return vs[i] + (y - ys[i]) * (vs[i - 1] - vs[i]) / (ys[i - 1] - ys[i]);
    const n = ys.length - 1; return vs[n] + (y - ys[n]) * (vs[n - 1] - vs[n]) / (ys[n - 1] - ys[n]);
  };
  const su = F.eyeU / L.eye[0];
  const P = g.attributes.position, UV = g.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    // ورا الراس وجنابها: لون بشرة سادة (ركن التكستشر)
    if (z < 0.035) UV.setXY(i, 0.01, 0.99);
    else UV.setXY(i, 0.5 + x * su, vOf(y));
  }
  UV.needsUpdate = true;
  geoCache.set(key, g);
  return g;
}

// الشعر: قشرة متفصلة على شكل الراس (humanshape.js)
function hairGeo(female, style) {
  const key = 'hairg' + female + style;
  if (geoCache.has(key)) return geoCache.get(key);
  const A = hairArrays(female, style);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2));
  g.setIndex(A.idx);
  g.computeVertexNormals();
  // نلحم خط اللحام ورا (أول وآخر عمود) عشان ميبانش خط
  const N = g.attributes.normal, NA = 72;
  for (let r = 0; r * (NA + 1) < N.count; r++) {
    const i0 = r * (NA + 1), i1 = i0 + NA;
    const x = N.getX(i0) + N.getX(i1), y = N.getY(i0) + N.getY(i1), z = N.getZ(i0) + N.getZ(i1), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(i0, x / l, y / l, z / l); N.setXYZ(i1, x / l, y / l, z / l);
  }
  geoCache.set(key, g);
  return g;
}
// الكوتشي: جنب الكوتشي مرسوم ومبثوق بالعرض
function sneakerGeos() {
  if (geoCache.has('sneaker')) return geoCache.get('sneaker');
  const up = new THREE.Shape();
  up.moveTo(-0.082, -0.035); up.lineTo(-0.088, 0.0);
  up.quadraticCurveTo(-0.09, 0.034, -0.074, 0.044); up.lineTo(-0.045, 0.03);
  up.quadraticCurveTo(-0.015, 0.022, 0.012, 0.042); up.lineTo(0.03, 0.045); up.lineTo(0.1, 0.012);
  up.quadraticCurveTo(0.15, -0.004, 0.152, -0.035); up.lineTo(-0.082, -0.035);
  const upper = new THREE.ExtrudeGeometry(up, { depth: 0.092, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 3, curveSegments: 8 });
  const so = new THREE.Shape();
  so.moveTo(-0.088, -0.066); so.lineTo(-0.093, -0.034); so.lineTo(0.158, -0.034);
  so.quadraticCurveTo(0.172, -0.04, 0.166, -0.058); so.quadraticCurveTo(0.16, -0.066, 0.145, -0.066); so.lineTo(-0.088, -0.066);
  const sole = new THREE.ExtrudeGeometry(so, { depth: 0.104, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
  for (const [g, dp] of [[upper, 0.092], [sole, 0.104]]) { g.translate(0, 0, -dp / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals(); }
  const r = { upper, sole };
  geoCache.set('sneaker', r);
  return r;
}
// عدسة نضارة شمس (ويفيرر)
function lensGeo(scale = 1) {
  const key = 'lens' + scale;
  if (geoCache.has(key)) return geoCache.get(key);
  const s = new THREE.Shape(), k = scale;
  s.moveTo(-0.022 * k, 0.014 * k); s.lineTo(0.024 * k, 0.015 * k);
  s.quadraticCurveTo(0.026 * k, -0.004 * k, 0.018 * k, -0.013 * k); s.lineTo(-0.012 * k, -0.015 * k);
  s.quadraticCurveTo(-0.024 * k, -0.012 * k, -0.022 * k, 0.014 * k);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -0.0015);
  geoCache.set(key, g);
  return g;
}

// دمج القطع الثابتة اللي ليها نفس الخامة جوه كل جزء من الجسم (عشان عدد الرسمات يقل والموبايل ميتقلش)
function mergeStatic(root) {
  const groups = [root];
  root.traverse(o => { if (o !== root && !o.isMesh) groups.push(o); });
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const g of groups) {
    const byMat = new Map();
    for (const c of g.children) {
      if (!c.isMesh || c.isSkinnedMesh || c.children.length || !c.geometry || !c.geometry.index || !c.geometry.index.isBufferAttribute) continue;
      const at = c.geometry.attributes;
      if (!at.normal || !at.uv || at.position.count > 2500) continue;
      if (c.scale.x * c.scale.y * c.scale.z <= 0) continue;
      const k = c.material.uuid;
      if (!byMat.has(k)) byMat.set(k, []);
      byMat.get(k).push(c);
    }
    for (const list of byMat.values()) {
      if (list.length < 2) continue;
      let nv = 0, ni = 0;
      for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index.count; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let vo = 0, io = 0;
      for (const m of list) {
        m.updateMatrix(); nm.getNormalMatrix(m.matrix);
        const G = m.geometry, P = G.attributes.position, N = G.attributes.normal, T = G.attributes.uv, I = G.index;
        for (let i = 0; i < P.count; i++) {
          v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m.matrix);
          pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
          v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize();
          nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
          uv[(vo + i) * 2] = T.getX(i); uv[(vo + i) * 2 + 1] = T.getY(i);
        }
        for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo;
        vo += P.count; io += I.count;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const mm = new THREE.Mesh(geo, list[0].material);
      mm.castShadow = true; mm.userData.merged = true;
      for (const m of list) g.remove(m);
      g.add(mm);
    }
  }
}
function disposeMerged(root) { root.traverse(o => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); }); }

function mesh(geo, material, parent, x = 0, y = 0, z = 0, sx, sy, sz) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (sx !== undefined) m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// ======================= اللوحات (الاسم والشات) =======================
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
const FONT = '"Segoe UI", Tahoma, "Noto Sans Arabic", Arial, sans-serif';
const ROLE_COLORS = { citizen: '#9be7ff', merchant: '#ffd166', police: '#4d96ff', doctor: '#7bf1a8', farmer: '#c3e88d', adventurer: '#ff9f43', artist: '#ff7eb6', chef: '#ffffff' };
function makeLabelSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 170;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.75, 1.75 * 170 / 512, 1);
  sp.renderOrder = 10;
  return { sprite: sp, canvas, tex };
}
function drawLabel(lbl, name, level, role, isSelf, flags) {
  const { canvas, tex } = lbl;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.direction = 'rtl'; ctx.textAlign = 'center';
  const admin = flags && flags.admin;
  ctx.font = `bold 46px ${FONT}`;
  const shown = admin ? '👑 ' + name : name;
  const roleLabel = admin ? 'أدمن' : ((S.OPTIONS.role.find(r => r.id === role) || {}).label || '');
  const w = Math.min(500, Math.max(ctx.measureText(shown).width + 60, 220));
  roundRect(ctx, (512 - w) / 2, 38, w, 124, 30);
  ctx.fillStyle = admin ? 'rgba(60,0,0,0.6)' : 'rgba(8,12,24,0.55)'; ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = admin ? 'rgba(255,60,60,0.95)' : isSelf ? 'rgba(120,220,255,0.9)' : 'rgba(255,255,255,0.25)';
  ctx.stroke();
  ctx.fillStyle = admin ? '#ff3b3b' : '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6;
  ctx.fillText(shown, 256, 90);
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillStyle = admin ? '#ff8080' : (ROLE_COLORS[role] || '#9be7ff');
  ctx.fillText(roleLabel, 256, 138);
  ctx.fillStyle = '#ffd34d'; ctx.font = `bold 28px ${FONT}`;
  ctx.direction = 'ltr'; ctx.textAlign = 'left';
  ctx.fillText('Lv' + level, (512 - w) / 2 + 18, 138);
  const icons = [];
  if (flags) { if (flags.wanted) icons.push('🚨'); if (flags.jailed) icons.push('⛓️'); if (flags.down) icons.push('🩸'); }
  if (icons.length) { ctx.textAlign = 'center'; ctx.font = `40px ${FONT}`; ctx.fillText(icons.join(' '), 256, 34); }
  ctx.shadowBlur = 0;
  tex.needsUpdate = true;
}
function wrapLines(ctx, text, maxW, maxLines) {
  const words = text.split(/\s+/);
  const lines = []; let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    if (lines.length >= maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] += '…';
  return lines;
}

// ======================= السلاح =======================
function buildWeapon(id) {
  const g = new THREE.Group();
  const u = geos();
  const black = mat('#1b1d20', 0.4, 0.6), grey = mat('#4b5058', 0.4, 0.5), wood = mat('#6b4428', 0.7);
  if (id === 'rifle') {
    mesh(u.box, black, g, 0, 0.0, 0.18, 0.05, 0.09, 0.62);
    mesh(u.box, black, g, 0, 0.01, 0.6, 0.025, 0.025, 0.3);
    mesh(u.box, wood, g, 0, -0.03, -0.22, 0.05, 0.1, 0.25);
    mesh(u.box, grey, g, 0, -0.1, 0.22, 0.04, 0.14, 0.06).rotation.x = 0.25;
    mesh(u.box, black, g, 0, -0.07, 0.0, 0.035, 0.1, 0.04).rotation.x = -0.3;
    mesh(u.box, grey, g, 0, 0.065, 0.12, 0.03, 0.03, 0.18);
  } else {
    mesh(u.box, black, g, 0, 0.02, 0.06, 0.035, 0.05, 0.19);
    mesh(u.box, grey, g, 0, -0.05, 0.0, 0.032, 0.11, 0.05).rotation.x = -0.25;
  }
  g.rotation.x = Math.PI / 2;
  g.position.y = -0.27;
  return g;
}

// ======================= الشخصية =======================
export class Character {
  constructor(appearance, opts = {}) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.phase = Math.random() * 10;
    this.time = Math.random() * 10;
    this.blinkT = 2 + Math.random() * 3;
    this.pose = {};
    this.opts = opts;
    this.level = 1;
    this.flags = {};
    this.weaponId = null;
    this.weaponMesh = null;
    this.fadedOn = false;
    this.recoil = 0;
    this.setAppearance(appearance || S.DEFAULT_CHARACTER);
    if (opts.label !== false) {
      this.label = makeLabelSprite();
      this.label.sprite.position.y = 2.2;
      this.root.add(this.label.sprite);
    }
    this.bubble = null;
    this.bubbleT = 0;
  }

  setAppearance(app) {
    this.app = Object.assign({}, S.DEFAULT_CHARACTER, app);
    this.body.traverse(o => { if (o.isMesh && o.material && o.material.userData && o.material.userData.own) o.material.dispose(); });
    disposeMerged(this.body);
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.mixer = null; this.real = null;
    const realTpl = ASSETS.characters && ASSETS.characters[this.app.body];
    if (realTpl) this.buildReal(realTpl); else this.build();
    if (this.weaponId) { const w = this.weaponId; this.weaponId = null; this.setWeapon(w); }
    if (this.fadedOn) { this.fadedOn = false; this.setFaded(true); }
    if (this.label) this.refreshLabel();
  }

  setLevel(level) { this.level = level; this.refreshLabel(); }
  setFlags(flags) { this.flags = Object.assign({}, flags); this.refreshLabel(); }
  refreshLabel() { if (this.label) drawLabel(this.label, this.app.name || '...', this.level, this.app.role, !!this.opts.isSelf, this.flags); }

  setWeapon(id) {
    if (this.weaponId === id) return;
    if (this.weaponMesh && this.weaponMesh.parent) this.weaponMesh.parent.remove(this.weaponMesh);
    this.weaponMesh = null; this.weaponId = id || null;
    const hand = this.real ? this.real.handR : this.parts && this.parts.elbowR;
    if (id && hand) {
      this.weaponMesh = buildWeapon(id);
      if (this.real) { this.weaponMesh.position.set(0, 0.08, 0.02); this.weaponMesh.rotation.set(Math.PI / 2, 0, 0); this.weaponMesh.scale.setScalar(this.real.attachScale); }
      hand.add(this.weaponMesh);
      if (this.fadedOn) this.weaponMesh.traverse(o => { if (o.isMesh) o.material = faded(o.material); });
    }
  }

  setFaded(on) {
    if (this.fadedOn === on) return;
    this.fadedOn = on;
    this.body.traverse(o => {
      if (!o.isMesh) return;
      if (on) { o.userData.solid = o.material; o.material = faded(o.material); o.castShadow = false; }
      else if (o.userData.solid) { o.material = o.userData.solid; o.castShadow = true; }
    });
  }

  muzzlePosition(out) {
    if (!this.weaponMesh) return this.root.getWorldPosition(out).setY(this.root.position.y + 1.4);
    this.weaponMesh.updateWorldMatrix(true, false);
    return out.set(0, 0, this.weaponId === 'rifle' ? 0.75 : 0.2).applyMatrix4(this.weaponMesh.matrixWorld);
  }

  // ---------------- الجسم المبني بالكود ----------------
  build() {
    const u = geos();
    const a = this.app;
    const female = a.body === 'female';
    const skin = skinMat(a.skin);
    const C = S.CLOTHES;
    const top = C[a.top] ? a.top : 'tshirt';
    const bottom = C[a.bottom] ? a.bottom : 'jeans';
    const D = THREE.DoubleSide;
    const knitTop = top === 'cardigan';
    const topMap = top === 'camo' ? pattern('camo') : top === 'floral' ? pattern('floral') : top === 'denim' ? pattern('denim') : knitTop ? pattern('knit') : top === 'hoodie' ? pattern('knit') : null;
    const topCol = top === 'camo' || top === 'floral' ? '#ffffff' : a.topColor;
    const topRough = top === 'puffer' || top === 'vest' || top === 'bomber' ? 0.55 : 0.85;
    const topM = top === 'leather' ? leatherMat(a.topColor) : fabric(topCol, { map: topMap, rough: topRough });
    const topMD = top === 'leather' ? leatherMat(a.topColor, D) : fabric(topCol, { map: topMap, rough: topRough, side: D });
    const topDark = top === 'leather' ? leatherMat(shade(a.topColor, 0.8)) : fabric(shade(a.topColor, 0.72), { map: top === 'camo' ? pattern('camo') : null });
    const stitchFor = () => fabric('#c9a35e');
    const denimLeg = bottom === 'jeans' || bottom === 'skinny';
    const botMap = bottom === 'pleated' ? pattern('plaid', a.bottomColor) : denimLeg ? pattern('denim') : (bottom === 'cargo' || bottom === 'pants' || bottom === 'shorts') ? pattern('twill') : bottom === 'joggers' ? pattern('knit') : null;
    const botM = fabric(bottom === 'pleated' ? '#ffffff' : a.bottomColor, { map: botMap, rough: 0.9 });
    const botDark = fabric(shade(a.bottomColor, 0.78), { map: botMap, rough: 0.9 });
    const shoeM = a.shoes === 'formal' ? mat(a.shoesColor, 0.22, 0.2) : fabric(a.shoesColor, { rough: 0.6 });
    const white = fabric('#f4f4f2'), sole = mat('#f2f2f0', 0.7), darkSole = mat('#2a2522', 0.8);
    const metal = mat('#c9cdd2', 0.28, 0.9), brass = mat('#b08d57', 0.35, 0.85);
    const isDress = top === 'dress' || top === 'floral';
    const sw = female ? 1.06 : 1.18;

    // ---- الحوض والرجلين ----
    const pelvis = new THREE.Group(); pelvis.position.y = 0.92; this.body.add(pelvis);
    const pxr = female ? 1.13 : 1.06;
    mesh(u.pelvis, isDress ? topM : botM, pelvis, 0, 0.02, 0, pxr, 0.62, 0.74);
    const longPants = !isDress && ['jeans', 'pants', 'joggers', 'cargo', 'skinny'].includes(bottom);
    const shortTop = ['tshirt', 'tank', 'shirt'].includes(a.top);
    if (!isDress && (longPants || bottom === 'shorts') && shortTop) {
      // الحزام/الوسط
      const belt = bottom === 'pants';
      mesh(u.cylOpen, belt ? leatherMat('#141414') : botDark, pelvis, 0, 0.09, 0, 0.15 * pxr + 0.004, 0.035, 0.115);
      if (belt) mesh(u.box, metal, pelvis, 0, 0.09, 0.118, 0.035, 0.026, 0.006);
      else {
        mesh(u.sphereLo, bottom === 'joggers' ? white : metal, pelvis, 0, 0.088, 0.118, 0.007, 0.007, 0.004);
        for (const lx of [-0.12, -0.06, 0.06, 0.12]) mesh(u.box, botDark, pelvis, lx * pxr, 0.09, Math.sqrt(Math.max(0, 1 - (lx / 0.165) ** 2)) * 0.117, 0.01, 0.042, 0.006);
      }
      // السوستة والجيوب
      mesh(u.box, botDark, pelvis, 0.008, 0.035, 0.108, 0.012, 0.075, 0.006);
      for (const sd of [1, -1]) {
        if (denimLeg || bottom === 'pants' || bottom === 'cargo') {
          const bp = mesh(u.box, botDark, pelvis, 0.058 * sd, -0.005, -0.1, 0.062, 0.07, 0.008); bp.rotation.set(0.2, 0.32 * sd, 0);
          if (denimLeg) { const bs = mesh(u.box, stitchFor(a.bottomColor), pelvis, 0.058 * sd, 0.022, -0.106, 0.064, 0.004, 0.004); bs.rotation.set(0.2, 0.32 * sd, 0); }
        }
      }
    }
    const tight = bottom === 'skinny' ? 0.9 : bottom === 'cargo' ? 1.08 : 1;
    const legs = [];
    for (const side of [1, -1]) {
      const leg = new THREE.Group(); leg.position.set(0.083 * side, -0.02, 0); pelvis.add(leg);
      if (!longPants) mesh(limb(0.4, female ? 0.1 : 0.097, 0.066), skin, leg, 0, 0, 0);
      const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
      if (!longPants) mesh(limb(0.39, 0.064, 0.045), skin, knee, 0, 0, 0);
      const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
      if (longPants) {
        mesh(limb(0.41, 0.111 * tight, 0.08 * tight), botM, leg, 0, 0.01, 0);
        mesh(limb(0.37, 0.08 * tight, (bottom === 'cargo' ? 0.066 : 0.062) * tight), botM, knee, 0, 0.0, 0);
        // خياطة جنب الرجل
        mesh(u.box, botDark, leg, 0.098 * side * tight, -0.2, 0, 0.004, 0.4, 0.012);
        if (denimLeg) mesh(u.cuff, fabric(shade(a.bottomColor, 1.25), { map: pattern('denim') }), knee, 0, -0.38, 0, 1.2 * tight, 1.2 * tight, 1.4).rotation.x = Math.PI / 2;
        if (bottom === 'joggers') {
          mesh(u.cuff, botM, knee, 0, -0.39, 0, 1.15, 1.15, 1.8).rotation.x = Math.PI / 2;
          mesh(u.box, white, leg, 0.092 * side, -0.2, 0, 0.012, 0.4, 0.03);
          mesh(u.box, white, knee, 0.07 * side, -0.18, 0, 0.012, 0.34, 0.03);
        }
        if (bottom === 'cargo') {
          // جيب جنب كبير بغطا وزرار + رباط عند الكاحل
          mesh(u.box, botM, leg, 0.1 * side, -0.25, 0.012, 0.028, 0.13, 0.115);
          mesh(u.box, botDark, leg, 0.104 * side, -0.185, 0.012, 0.03, 0.035, 0.12);
          mesh(u.sphereLo, botDark, leg, 0.12 * side, -0.19, 0.012, 0.006);
          mesh(u.box, botDark, knee, 0, 0.0, 0.07 * tight, 0.11, 0.008, 0.01);
          for (let r = 0; r < 2; r++) mesh(u.cuff, botM, knee, 0, -0.34 - r * 0.022, 0, 1.18, 1.18, 1.5).rotation.x = Math.PI / 2;
        }
      } else if (bottom === 'shorts' && !isDress) mesh(limb(0.2, 0.1, 0.09), botM, leg, 0, 0.01, 0);
      this.buildShoe(foot, knee, side, a, u, shoeM, white, sole, darkSole, skin);
      legs.push({ leg, knee });
    }
    if (isDress) mesh(u.dress, fabric(top === 'floral' ? '#ffffff' : a.topColor, { map: top === 'floral' ? pattern('floral') : null, side: D }), pelvis, 0, 0.08, 0);
    else if (bottom === 'skirt') mesh(u.skirt, fabric(a.bottomColor, { side: D }), pelvis, 0, 0.08, 0);
    else if (bottom === 'pleated') mesh(u.pleated, fabric('#ffffff', { map: pattern('plaid', a.bottomColor), side: D }), pelvis, 0, 0.08, 0);

    // ---- الجسم الفوقاني ----
    const spine = new THREE.Group(); spine.position.y = 0.95; this.body.add(spine);
    mesh(torsoGeo(female), skin, spine, 0, 0, 0, sw, 1, 0.66);
    mesh(u.neck, skin, spine, 0, 0.57, 0.005);
    const shell = (m, grow = 0.012, zs = 0.66) => mesh(torsoGeo(female, grow), m, spine, 0, 0, 0, sw, 1, zs + grow * 0.6);
    // قطعة ملزوقة على السطح
    const onBody = (m, w, h, d, cx, cy, grow, zs = 0.66, back = false) => mesh(patchGeo(w, h, d, cx, cy, { female, grow, zs, sw, back }), m, spine, 0, 0, 0);
    const surfZ = (x, y, grow, zs = 0.66) => { const r = torsoR(female, y) + grow + hemFlare(y, grow); return r * (zs + grow * 0.6) * Math.sqrt(Math.max(0.02, 1 - (x / (r * sw)) ** 2)); };
    const crew = (m) => { mesh(u.ring, m, spine, 0, 0.548, 0.004, 0.066, 0.06, 0.035).rotation.x = Math.PI / 2 + 0.25; };
    const band = (m, y, grow, h = 0.055, zs = 0.66) => { const r = torsoR(female, y) + grow + hemFlare(y, grow) + 0.004; mesh(u.cylOpen, m, spine, 0, y, 0, r * sw, h, r * (zs + grow * 0.6)); };
    let sleeve = 'none', sleeveM = topM, sleeveK = 1, cuffM = topDark, cuffRib = false;
    // جاكيت مفتوح: تيشيرت جوه + جسم الجاكيت بفتحة من قدام + ياقة
    const openFront = (inner, opts = {}) => {
      const grow = opts.grow || 0.024, zs = 0.68, gap = opts.gap || 0.17;
      shell(inner, 0.01); crew(inner);
      mesh(jacketGeo(female, grow, gap), opts.body || topMD, spine, 0, 0, 0, sw, 1, zs + grow * 0.6);
      const ex = Math.sin(gap) * (0.16 + grow) * sw;
      return { grow, zs, ex };
    };
    const lapels = (m, wide, y0 = 0.44) => {
      for (const s of [1, -1]) {
        const lx = 0.062 * s * (wide ? 1.15 : 1);
        const lp = mesh(u.box, m, spine, lx, y0, surfZ(lx, y0, 0.03, 0.68) + 0.004, wide ? 0.06 : 0.045, 0.16, 0.007);
        lp.rotation.set(-0.1, 0.16 * s, -0.42 * s);
      }
      mesh(u.halfRing, m, spine, 0, 0.555, -0.005, 0.078, 0.075, 0.12).rotation.x = -Math.PI / 2 + 0.3;
    };
    switch (top) {
      case 'tshirt': shell(topM); sleeve = 'short'; crew(topDark); break;
      case 'tank': shell(topM); for (const s of [1, -1]) mesh(u.box, topM, spine, 0.085 * s, 0.5, 0.05, 0.03, 0.09, 0.02); break;
      case 'dress': case 'floral': shell(topM); if (top === 'floral') for (const s of [1, -1]) mesh(u.box, topM, spine, 0.085 * s, 0.5, 0.05, 0.025, 0.09, 0.02); break;
      case 'shirt':
        shell(topM); sleeve = 'long';
        for (const s of [1, -1]) { const c = mesh(u.box, topM, spine, 0.04 * s, 0.55, 0.07, 0.07, 0.03, 0.05); c.rotation.z = 0.5 * s; }
        for (let i = 0; i < 4; i++) mesh(u.sphereLo, white, spine, 0, 0.14 + i * 0.09, surfZ(0, 0.14 + i * 0.09, 0.012) + 0.003, 0.008);
        onBody(topDark, 0.006, 0.44, 0.003, 0.004, 0.27, 0.012);
        onBody(topDark, 0.05, 0.05, 0.004, 0.07, 0.38, 0.012);
        break;
      case 'hoodie': {
        // هودي واسع: كابيشون نايم على الضهر، جيب كانجارو، أربطة، ريب تحت وفي الكمام
        const g = 0.024, zs = 0.68;
        shell(topM, g, zs); sleeve = 'long'; sleeveK = 1.12; cuffRib = true;
        const ribM = fabric(shade(a.topColor, 0.9), { map: pattern('knit') });
        cuffM = ribM;
        const hood = mesh(u.dome, topMD, spine, 0, 0.5, -0.085, 0.135 * (female ? 0.95 : 1), 0.045, 0.15); hood.rotation.x = -1.42;
        const rim = mesh(u.ring, topM, spine, 0, 0.535, -0.008, 0.088 * (female ? 0.95 : 1), 0.08, 0.17); rim.rotation.x = Math.PI / 2 + 0.38;
        // الأربطة
        for (const s of [1, -1]) {
          const sx = 0.026 * s, y = 0.425;
          const st = mesh(u.cyl, white, spine, sx, y, surfZ(sx, y, g, zs) + 0.007, 0.0035, 0.13, 0.0035); st.rotation.z = 0.06 * s;
          mesh(u.cyl, metal, spine, sx - 0.004 * s, 0.352, surfZ(sx, 0.352, g, zs) + 0.007, 0.0045, 0.018, 0.0045);
        }
        // جيب الكانجارو
        onBody(topM, 0.2, 0.1, 0.008, 0, 0.115, g, zs);
        onBody(topDark, 0.008, 0.095, 0.009, 0.098, 0.112, g, zs); onBody(topDark, 0.008, 0.095, 0.009, -0.098, 0.112, g, zs);
        onBody(topDark, 0.2, 0.005, 0.009, 0, 0.165, g, zs);
        band(ribM, -0.035, g, 0.06, zs);
        break;
      }
      case 'vest':
        shell(white); sleeve = 'short'; sleeveM = white;
        mesh(torsoGeo(female, 0.03), topM, spine, 0, 0, 0, sw, 1, 0.72);
        for (let i = 0; i < 3; i++) mesh(u.torus, topDark, spine, 0, 0.13 + i * 0.13, 0, 0.16 * sw, 0.16 * 0.85, 0.12).rotation.x = Math.PI / 2;
        break;
      case 'puffer': case 'bomber': {
        const puffy = top === 'puffer';
        mesh(torsoGeo(female, puffy ? 0.035 : 0.022), topM, spine, 0, 0, 0, sw, 1, puffy ? 0.74 : 0.7); sleeve = 'long'; sleeveK = puffy ? 1.3 : 1.15;
        if (puffy) for (let i = 0; i < 4; i++) mesh(u.torus, topM, spine, 0, 0.08 + i * 0.12, 0, 0.165 * sw, 0.17 * 0.82, 0.15).rotation.x = Math.PI / 2;
        else { band(fabric('#222222', { map: pattern('knit') }), -0.03, 0.022, 0.06, 0.7); onBody(metal, 0.07, 0.006, 0.004, -0.085, 0.36, 0.022, 0.7); cuffM = fabric('#222222', { map: pattern('knit') }); cuffRib = true; }
        mesh(u.cyl, puffy ? topM : fabric('#222222', { map: pattern('knit') }), spine, 0, 0.56, 0, 0.085, 0.08, 0.075);
        onBody(metal, 0.007, 0.52, 0.004, 0, 0.27, puffy ? 0.035 : 0.022, puffy ? 0.74 : 0.7);
        break;
      }
      case 'varsity': {
        // فارسيتي: جسم بلون + كمام بلون تاني + ريب مقلم + كباسين
        const acc = lum(a.topColor) > 0.5 ? '#151515' : '#f2b922';
        const ribM = fabric('#ffffff', { map: ribTex(a.topColor, acc) });
        const J = openFront(white, { grow: 0.024, gap: 0.16 });
        sleeve = 'long'; sleeveM = fabric(acc, { rough: 0.5, clearcoat: 0.25 }); sleeveK = 1.1; cuffM = ribM; cuffRib = true;
        const rim = mesh(u.ring, ribM, spine, 0, 0.54, 0.0, 0.088, 0.08, 0.1); rim.rotation.x = Math.PI / 2 + 0.35;
        band(ribM, -0.035, J.grow, 0.065, J.zs);
        const snap = mat('#e9e9e6', 0.3, 0.3);
        for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const y = 0.06 + i * 0.085, x = (J.ex + 0.012) * s; mesh(u.sphereLo, snap, spine, x, y, surfZ(x, y, J.grow, J.zs) + 0.003, 0.0085, 0.0085, 0.005); }
        for (const s of [1, -1]) { onBody(fabric(acc), 0.014, 0.1, 0.006, 0.105 * s, 0.13, J.grow, J.zs); onBody(fabric(shade(a.topColor, 0.55)), 0.006, 0.09, 0.007, 0.105 * s - 0.006 * s, 0.13, J.grow, J.zs); }
        break;
      }
      case 'leather': {
        // جاكيت جلد بايكر: تيشيرت رمادي، ياقة عريضة بكباسين، سوست
        const J = openFront(fabric('#8e9094', { map: pattern('knit') }), { grow: 0.026, gap: 0.2, body: leatherMat(a.topColor, D) });
        sleeve = 'long'; sleeveK = 1.06; cuffM = leatherMat(shade(a.topColor, 0.85));
        lapels(topM, true);
        for (const s of [1, -1]) {
          mesh(u.sphereLo, metal, spine, 0.105 * s, 0.4, surfZ(0.105 * s, 0.4, 0.03, 0.68) + 0.008, 0.006, 0.006, 0.004);
          onBody(metal, 0.006, 0.5, 0.004, (J.ex + 0.004) * s, 0.21, J.grow, J.zs);
          // جيوب تحت بسوستة
          onBody(metal, 0.075, 0.005, 0.004, 0.1 * s, 0.11, J.grow, J.zs);
          // كتافات
          const ep = mesh(u.box, topM, spine, 0.13 * s * sw * 0.85, 0.515, 0.0, 0.085, 0.008, 0.03); ep.rotation.z = -0.35 * s;
          mesh(u.sphereLo, metal, spine, 0.1 * s * sw * 0.85, 0.53, 0.012, 0.005);
        }
        onBody(metal, 0.07, 0.005, 0.004, -0.085, 0.33, J.grow, J.zs);
        band(topDark, -0.035, J.grow, 0.05, J.zs);
        break;
      }
      case 'denim': case 'camo': {
        // جاكيت جينز/مموه: ياقة، جيوب صدر بغطيان وزراير، خياطات، حزام تحت
        const J = openFront(fabric(top === 'denim' ? '#1f2633' : '#2b2c25', { map: pattern('knit') }), { grow: 0.024, gap: 0.16 });
        sleeve = 'long'; sleeveK = 1.06;
        const st = top === 'denim' ? fabric('#d9b36c') : fabric(shade(a.topColor, 0.5));
        const btn = top === 'denim' ? brass : mat('#3b3a30', 0.5);
        lapels(topM, false, 0.47);
        for (const s of [1, -1]) {
          onBody(topM, 0.072, 0.07, 0.006, 0.088 * s, 0.33, J.grow, J.zs);
          onBody(topDark, 0.078, 0.03, 0.008, 0.088 * s, 0.375, J.grow, J.zs);
          mesh(u.sphereLo, btn, spine, 0.088 * s, 0.37, surfZ(0.088 * s, 0.37, J.grow, J.zs) + 0.012, 0.0065, 0.0065, 0.004);
          onBody(st, 0.004, 0.25, 0.003, 0.07 * s, 0.14, J.grow, J.zs);
          onBody(st, 0.004, 0.25, 0.003, 0.11 * s, 0.14, J.grow, J.zs);
          onBody(st, 0.13, 0.004, 0.003, 0.1 * s, 0.425, J.grow, J.zs);
          onBody(st, 0.004, 0.5, 0.003, (J.ex + 0.01) * s, 0.21, J.grow, J.zs);
        }
        for (let i = 0; i < 4; i++) { const y = 0.08 + i * 0.1, x = J.ex + 0.016; mesh(u.sphereLo, btn, spine, x, y, surfZ(x, y, J.grow, J.zs) + 0.004, 0.0065, 0.0065, 0.004); }
        band(topDark, -0.035, J.grow, 0.05, J.zs);
        break;
      }
      case 'cardigan': case 'jacket': case 'suit': case 'coat': {
        const inner = top === 'suit' ? white : top === 'coat' ? fabric('#e7e1d6') : top === 'cardigan' ? fabric('#f4f1ea') : fabric('#f1efe8');
        const J = openFront(inner, { grow: top === 'coat' ? 0.03 : 0.022, gap: top === 'cardigan' ? 0.14 : 0.2 });
        sleeve = 'long'; sleeveK = 1.05;
        if (top !== 'cardigan') lapels(topDark, top === 'coat');
        if (top === 'suit') { onBody(mat('#a3171f', 0.5), 0.035, 0.22, 0.006, 0, 0.32, 0.012); onBody(white, 0.04, 0.025, 0.006, -0.1, 0.4, J.grow, J.zs); }
        if (top === 'jacket') onBody(metal, 0.006, 0.5, 0.004, J.ex + 0.004, 0.21, J.grow, J.zs);
        if (top === 'cardigan') for (let i = 0; i < 4; i++) { const y = 0.1 + i * 0.1, x = J.ex + 0.01; mesh(u.sphereLo, mat('#8a6a3a', 0.4), spine, x, y, surfZ(x, y, J.grow, J.zs) + 0.004, 0.008); }
        if (top === 'coat') { mesh(u.coatTail, fabric(a.topColor, { side: D }), pelvis, 0, 0.12, 0); band(topDark, 0.06, J.grow, 0.05, J.zs); }
        break;
      }
      default: shell(topM); sleeve = 'short';
    }

    // ---- الراس والوش ----
    const head = new THREE.Group(); head.position.y = 0.6; head.scale.setScalar(1.14); spine.add(head);
    this.buildFace(head, u, a, female, skin);
    this.buildHair(head, hairMat2(a.hairColor), u, a);
    this.buildHeadwear(head, u, a);

    // ---- الدراعات والإيدين ----
    const arms = [], hands = [];
    for (const side of [1, -1]) {
      const arm = new THREE.Group(); arm.position.set((female ? 0.17 : 0.2) * side, 0.47, 0); spine.add(arm);
      mesh(u.sphereLo, sleeve === 'none' ? skin : sleeveM, arm, -0.008 * side, -0.02, 0, 0.052 * sleeveK, 0.045, 0.054 * sleeveK);
      if (sleeve !== 'long') mesh(limb(0.28, 0.054, 0.044), skin, arm, 0, 0, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.3; arm.add(elbow);
      mesh(limb(sleeve === 'long' ? 0.08 : 0.25, 0.043, 0.031), skin, elbow, 0, sleeve === 'long' ? -0.17 : 0, 0);
      const hand = new THREE.Group(); hand.position.y = -0.255; elbow.add(hand);
      hands.push(this.buildHand(hand, side, skin, u, female));
      if (sleeve === 'short') mesh(u.shortSleeve, sleeveM, arm, 0, -0.07, 0, 1.0, 1, 1.0);
      else if (sleeve === 'long') {
        mesh(limb(0.29, 0.058 * sleeveK, 0.052 * sleeveK), sleeveM, arm, 0, -0.008, 0);
        mesh(limb(cuffRib ? 0.19 : 0.225, 0.054 * sleeveK, 0.047 * sleeveK), sleeveM, elbow, 0, 0.0, 0);
        if (cuffRib) mesh(u.cylOpen, cuffM, elbow, 0, -0.215, 0, 0.041 * sleeveK, 0.055, 0.041 * sleeveK);
        else mesh(u.cuff, cuffM, elbow, 0, -0.225, 0, 1.0 * sleeveK, 1.0 * sleeveK, 1.6).rotation.x = Math.PI / 2;
        if (top === 'leather') mesh(u.box, metal, elbow, 0.046 * side, -0.19, 0, 0.004, 0.06, 0.006);
        if (top === 'denim' || top === 'camo') mesh(u.sphereLo, top === 'denim' ? brass : mat('#3b3a30', 0.5), elbow, 0, -0.215, 0.048, 0.006);
      }
      if (side === 1 && a.extra === 'watch') mesh(u.cyl, mat(a.extraColor, 0.3, 0.7), elbow, 0, -0.2, 0, 0.04, 0.03, 0.04);
      if (side === 1 && a.extra === 'handbag') {
        const bagM = fabric(a.extraColor, { rough: 0.4, clearcoat: 0.4 });
        mesh(u.box, bagM, elbow, 0.08, -0.17, 0, 0.06, 0.16, 0.22);
        mesh(u.torus, bagM, elbow, 0.05, -0.04, 0, 0.07, 0.09, 0.07).rotation.y = Math.PI / 2;
      }
      arms.push({ arm, elbow, hand });
    }
    this.buildExtra(spine, u, a);
    mergeStatic(this.body);
    this.parts = { pelvis, spine, head, hands, legL: legs[0].leg, kneeL: legs[0].knee, legR: legs[1].leg, kneeR: legs[1].knee, armL: arms[0].arm, elbowL: arms[0].elbow, armR: arms[1].arm, elbowR: arms[1].elbow };
  }

  // ---------- الجزمة ----------
  buildShoe(foot, knee, side, a, u, shoeM, white, sole, darkSole, skin) {
    const sh = a.shoes;
    if (sh === 'boots' || sh === 'ankleboots') {
      const tall = sh === 'boots' ? 0.22 : 0.14;
      mesh(u.box, shoeM, foot, 0, 0.0, 0.035, 0.11, 0.11, 0.24);
      mesh(u.sphereLo, shoeM, foot, 0, -0.005, 0.13, 0.055, 0.05, 0.06);
      mesh(u.box, darkSole, foot, 0, -0.055, 0.035, 0.115, 0.03, 0.26);
      if (sh === 'ankleboots') mesh(u.box, darkSole, foot, 0, -0.04, -0.07, 0.07, 0.06, 0.05);
      mesh(u.cyl, shoeM, knee, 0, -0.43 + tall / 2, 0, 0.068, tall, 0.068);
    } else if (sh === 'formal') {
      mesh(u.box, shoeM, foot, 0, -0.01, 0.03, 0.1, 0.075, 0.24);
      mesh(u.sphereLo, shoeM, foot, 0, -0.012, 0.13, 0.05, 0.04, 0.07);
      mesh(u.box, darkSole, foot, 0, -0.03, -0.075, 0.09, 0.05, 0.05);
    } else if (sh === 'sandals') {
      mesh(u.box, skin, foot, 0, -0.01, 0.04, 0.09, 0.05, 0.21);
      mesh(u.box, darkSole, foot, 0, -0.045, 0.04, 0.11, 0.025, 0.24);
      mesh(u.box, shoeM, foot, 0, 0.0, 0.08, 0.1, 0.02, 0.04);
      mesh(u.box, shoeM, foot, 0, 0.0, -0.02, 0.1, 0.02, 0.04);
    } else {
      // كوتشي: وش مبثوق + نعل أبيض + نعل تحتاني غامق + رباط + لسان + شريط جنب
      const G = sneakerGeos();
      mesh(G.upper, shoeM, foot, 0, 0, 0);
      mesh(G.sole, sole, foot, 0, 0, 0);
      mesh(u.box, darkSole, foot, 0, -0.07, 0.037, 0.112, 0.008, 0.252);
      for (let i = 0; i < 5; i++) { const z = 0.03 + i * 0.016; mesh(u.box, white, foot, 0, 0.045 - (z - 0.03) / 0.07 * 0.033 + 0.01, z, 0.058, 0.004, 0.007); }
      mesh(u.box, fabric(shade(a.shoesColor, 0.8)), foot, 0, 0.062, 0.01, 0.05, 0.03, 0.016).rotation.x = -0.35;
      mesh(u.box, white, foot, 0, 0.04, -0.1, 0.03, 0.028, 0.008);
      for (const s of [1, -1]) { const st = mesh(u.box, white, foot, 0.059 * s, 0.0, 0.03, 0.003, 0.01, 0.1); st.rotation.x = 0.22; }
      if (sh === 'hightops') mesh(u.cyl, shoeM, knee, 0, -0.37, 0, 0.064, 0.12, 0.064);
    }
  }

  // ---------- الوش: راس متنحت + عينين بجفون ورموش + حواجب + مناخير + شفايف + ودان ----------
  buildFace(head, u, a, female, skin) {
    const HC = [0, 0.115, 0.0];
    const R = female ? HEAD_R.female : HEAD_R.male;
    // الراس بالوش الحقيقي (من صورة الوش اللي في assets/faces)
    mesh(headFaceGeo(female), faceMat(a.skin, female), head, HC[0], HC[1], HC[2]);
    this.eyes = [];
    // الودان (بتستخبى تحت الشعر الطويل والبوب)
    if (!['bob', 'long'].includes(a.hair) || (a.hat && a.hat !== 'nohat' && false)) for (const side of [1, -1]) {
      const eg = new THREE.Group();
      eg.position.set((R[0] - 0.004) * side, HC[1] + 0.0, HC[2] - 0.008);
      eg.rotation.y = -0.32 * side; eg.scale.x = side;
      head.add(eg);
      mesh(u.helix, skin, eg, 0.004, 0.004, 0, 0.022, 0.03, 0.018);
      mesh(u.sphereLo, skin, eg, 0.0, 0.0, -0.001, 0.006, 0.021, 0.013);
      mesh(u.sphereLo, mat(shade(a.skin, 0.62), 0.7), eg, 0.003, -0.002, 0.003, 0.003, 0.009, 0.006);
      mesh(u.sphereLo, skin, eg, 0.003, -0.028, 0.005, 0.0055, 0.009, 0.008);
      mesh(u.sphereLo, skin, eg, 0.004, -0.006, 0.015, 0.004, 0.006, 0.004);
    }
  }

  // ---------- الإيد: كف + 4 صوابع بعقلتين + إبهام + ضوافر ----------
  buildHand(hand, side, skin, u, female) {
    const k = female ? 0.92 : 1;
    const nailM = cached('nail' + skin.color.getHexString(), () => new THREE.MeshPhysicalMaterial({ color: lighter('#' + skin.color.getHexString(), 0.3), roughness: 0.25, clearcoat: 0.8 }));
    mesh(u.sphere, skin, hand, 0, -0.042 * k, 0, 0.017 * k, 0.05 * k, 0.037 * k);
    mesh(u.sphere, skin, hand, 0.002 * side, -0.078 * k, 0, 0.015 * k, 0.016 * k, 0.038 * k);
    const fingers = [];
    const F = [[0.024, 0.036, 0.032, 0.0084], [0.008, 0.04, 0.035, 0.0087], [-0.008, 0.038, 0.033, 0.0082], [-0.023, 0.03, 0.027, 0.0072]];
    for (const [fz, l1, l2, r] of F) {
      const kn = new THREE.Group(); kn.position.set(0, -0.082 * k, fz * k); hand.add(kn);
      mesh(limb(l1 * k, r * k, r * 0.9 * k, 8), skin, kn, 0, 0, 0);
      const mid = new THREE.Group(); mid.position.y = -l1 * k; kn.add(mid);
      mesh(limb(l2 * k, r * 0.9 * k, r * 0.72 * k, 8), skin, mid, 0, 0, 0);
      mesh(u.nail, nailM, mid, side * r * 0.62 * k, -l2 * k * 0.78, 0, r * 0.3 * k, r * 1.05 * k, r * 0.72 * k);
      fingers.push({ kn, mid });
    }
    const th = new THREE.Group(); th.position.set(-0.008 * side, -0.03 * k, 0.034 * k); hand.add(th);
    th.rotation.set(-0.75, 0, -0.35 * side);
    mesh(limb(0.03 * k, 0.0115 * k, 0.0098 * k, 8), skin, th, 0, 0, 0);
    const tm = new THREE.Group(); tm.position.y = -0.03 * k; th.add(tm);
    mesh(limb(0.025 * k, 0.0098 * k, 0.0082 * k, 8), skin, tm, 0, 0, 0);
    mesh(u.nail, nailM, tm, side * 0.006 * k, -0.019 * k, 0.002, 0.003 * k, 0.009 * k, 0.0068 * k);
    return { side, fingers, th, tm, curl: -1 };
  }

  setHandCurl(h, c) {
    if (Math.abs(h.curl - c) < 0.01) return;
    h.curl = c;
    for (let i = 0; i < h.fingers.length; i++) {
      const f = h.fingers[i], cc = c * (1 + i * 0.06);
      f.kn.rotation.z = -h.side * cc * 1.15; f.mid.rotation.z = -h.side * cc * 1.3;
    }
    h.th.rotation.z = -0.35 * h.side - h.side * c * 0.5; h.tm.rotation.z = -h.side * c * 0.6;
  }

  buildHair(head, hairM, u, a) {
    const hg = new THREE.Group(); hg.position.y = 0.115; head.add(hg);
    const female = a.body === 'female';
    const R = female ? HEAD_R.female : HEAD_R.male;
    // غطا الشعر: خط الشعر قدام فوق الجبهة وورا عند الرقبة
    const cap = (t = 0.007) => mesh(u.hairTop, hairM, hg, 0, 0.004, -0.004, R[0] + t, R[1] + t, R[2] + t + 0.002);
    const hatOn = a.hat && a.hat !== 'nohat';
    let style = a.hair;
    if (hatOn && ['afro', 'spiky', 'mohawk', 'bun'].includes(style)) style = 'short';
    const clump = (x, y, z, len, r, rx, rz) => { const m = mesh(limb(len, r, r * 0.55, 10), hairM, hg, x, y, z); m.rotation.set(rx, 0, rz); return m; };
    switch (style) {
      case 'short': {
        // قصير مليان (زي صورة الولد): حجم فوق وقُصة لقدام وجناب خفيفة
        mesh(hairGeo(female, hatOn ? 'flat' : 'short'), hairMat2(a.hairColor, THREE.DoubleSide), hg, 0, 0, 0);
        break;
      }
      case 'bob': {
        // بوب لحد الدقن بفرق جنب (زي صورة البنت)
        mesh(hairGeo(female, 'bob'), hairMat2(a.hairColor, THREE.DoubleSide), hg, 0, 0, 0);
        break;
      }
      case 'long': {
        cap(0.009);
        for (let i = 0; i < 7; i++) {
          const ang = Math.PI * (0.5 + i / 6);
          const x = Math.cos(ang) * 0.1, z = Math.sin(ang) * 0.085 - 0.02;
          clump(x, 0.02, z, 0.3 + (i % 2) * 0.04, 0.045, -0.12 - (z < -0.05 ? 0.1 : 0), x * 1.2);
        }
        for (const s of [1, -1]) { clump(0.1 * s, 0.03, 0.04, 0.26, 0.032, 0.05, 0.16 * s); clump(0.085 * s, 0.07, 0.07, 0.22, 0.026, 0.12, 0.25 * s); }
        mesh(u.sphereLo, hairM, hg, 0.04, 0.08, 0.09, 0.06, 0.025, 0.03).rotation.z = -0.3;
        break;
      }
      case 'ponytail':
        cap(0.007);
        mesh(u.sphereLo, hairM, hg, 0, 0.02, -0.12, 0.035);
        clump(0, 0.01, -0.14, 0.24, 0.04, -0.35, 0);
        break;
      case 'spiky':
        cap(0.005);
        for (let i = 0; i < 11; i++) {
          const ang = (i / 11) * Math.PI * 2, tilt = 0.5;
          const s = mesh(u.cone, hairM, hg, 0, 0, 0, 0.035, 0.12, 0.035);
          const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(tilt), Math.cos(tilt), Math.cos(ang) * Math.sin(tilt) - 0.25).normalize();
          s.position.copy(dir.clone().multiplyScalar(0.115));
          s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        }
        break;
      case 'afro': mesh(u.sphere, hairM, hg, 0, 0.04, -0.025, 0.18, 0.17, 0.18); break;
      case 'bun': cap(0.007); mesh(u.sphere, hairM, hg, 0, 0.12, -0.075, 0.055); break;
      case 'mohawk':
        for (let i = 0; i < 7; i++) {
          const ang = -0.5 + i * 0.36;
          const s = mesh(u.cone, hairM, hg, 0, Math.cos(ang) * 0.12, Math.sin(-ang) * 0.115, 0.02, 0.15, 0.045);
          s.rotation.x = -ang;
        }
        cap(0.002).material = mat(shade(a.hairColor, 0.7), 0.9);
        break;
      default: break;
    }
  }

  buildHeadwear(head, u, a) {
    const black = mat('#141414', 0.3, 0.4);
    const hc = a.hatColor || '#222222';
    switch (a.hat) {
      case 'cap': {
        const m = fabric(hc, { rough: 0.7, map: pattern('twill') });
        mesh(u.capTop, m, head, 0, 0.142, -0.008, 0.88, 0.84, 0.94).rotation.x = -0.16;
        mesh(u.curvedBrim, m, head, 0, 0.183, 0.078).rotation.x = 0.1;
        mesh(u.sphereLo, m, head, 0, 0.264, -0.02, 0.011);
        const seam = fabric(shade(hc, 0.7));
        for (const r of [-0.5, 0.5]) { const sm = mesh(u.box, seam, head, Math.sin(r) * 0.06, 0.235, Math.cos(r) * 0.06 - 0.01, 0.003, 0.06, 0.003); sm.rotation.set(-0.9, r, 0); }
        break;
      }
      case 'beanie': { const m = fabric(hc, { map: pattern('knit') }); mesh(u.capTop, m, head, 0, 0.13, -0.01, 1.02, 1.25, 1.05).rotation.x = -0.2; mesh(u.torus, m, head, 0, 0.16, 0, 0.135, 0.135, 0.16).rotation.x = Math.PI / 2 - 0.2; break; }
      case 'cowboy': { const m = fabric(hc, { rough: 0.85 }); mesh(u.cyl, m, head, 0, 0.23, -0.01, 0.24, 0.015, 0.24); mesh(u.cyl, m, head, 0, 0.3, -0.01, 0.115, 0.13, 0.125); mesh(u.cylOpen, mat('#3b2a1e', 0.6), head, 0, 0.25, -0.01, 0.118, 0.03, 0.128); break; }
      case 'tophat': { const m = fabric(hc, { rough: 0.5 }); mesh(u.cyl, m, head, 0, 0.23, -0.01, 0.19, 0.015, 0.19); mesh(u.cyl, m, head, 0, 0.35, -0.01, 0.115, 0.24, 0.115); mesh(u.cylOpen, mat('#a3171f', 0.5), head, 0, 0.26, -0.01, 0.117, 0.04, 0.117); break; }
      case 'crown': {
        const gold = mat('#ffcc33', 0.22, 0.95);
        mesh(u.cylOpen, gold, head, 0, 0.26, -0.01, 0.125, 0.06, 0.125);
        for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2; mesh(u.cone, gold, head, Math.sin(an) * 0.12, 0.32, Math.cos(an) * 0.12 - 0.01, 0.022, 0.08, 0.022); }
        mesh(u.sphereLo, mat('#e0115f', 0.15, 0.3), head, 0, 0.26, 0.12, 0.018);
        break;
      }
      default: break;
    }
    const female = a.body === 'female';
    const ey = 0.115 + (female ? 0.0091 : 0.0096), ez = female ? 0.108 : 0.113, ex = female ? 0.032 : 0.0345, hx = female ? 0.094 : 0.1;
    const temples = (m) => { for (const s of [1, -1]) { const t = mesh(u.box, m, head, (ex + 0.026) * s + (hx - ex - 0.026) * s * 0.5, ey + 0.004, ez * 0.5 - 0.004, 0.004, 0.006, ez + 0.01); t.rotation.y = -0.33 * s; } };
    if (a.glasses === 'glasses') {
      for (const s of [1, -1]) mesh(u.lens, black, head, ex * s, ey, ez, 1.08, 0.9, 1);
      mesh(u.box, black, head, 0, ey + 0.004, ez + 0.002, 0.014, 0.004, 0.004);
      temples(black);
    } else if (a.glasses === 'sunglasses') {
      const gl = cached('sung', () => new THREE.MeshPhysicalMaterial({ color: '#0b0b0b', roughness: 0.05, metalness: 0.6, clearcoat: 1 }));
      const fr = mat('#121212', 0.35, 0.2);
      for (const s of [1, -1]) {
        const f = mesh(lensGeo(1.16), fr, head, ex * s, ey + 0.001, ez - 0.001); f.scale.x = s;
        const l = mesh(lensGeo(1), gl, head, ex * s, ey + 0.001, ez + 0.0015); l.scale.x = s;
      }
      mesh(u.box, fr, head, 0, ey + 0.009, ez + 0.002, 0.016, 0.005, 0.005);
      temples(fr);
    }
    if (a.extra === 'headphones') {
      mesh(u.band, mat('#222222', 0.4, 0.3), head, 0, 0.115, 0);
      for (const s of [1, -1]) mesh(u.cyl, mat(a.extraColor, 0.4), head, 0.13 * s, 0.105, 0, 0.045, 0.04, 0.045).rotation.z = Math.PI / 2;
    }
  }

  buildExtra(spine, u, a) {
    const c = fabric(a.extraColor || '#795548');
    switch (a.extra) {
      case 'backpack':
        mesh(u.box, c, spine, 0, 0.3, -0.16, 0.26, 0.34, 0.13);
        mesh(u.box, fabric(shade(a.extraColor || '#795548', 0.7)), spine, 0, 0.2, -0.235, 0.2, 0.12, 0.04);
        for (const s of [1, -1]) mesh(u.box, c, spine, 0.09 * s, 0.35, 0.1, 0.03, 0.3, 0.02);
        break;
      case 'scarf':
        mesh(u.torus, c, spine, 0, 0.53, 0, 0.085, 0.085, 0.13).rotation.x = Math.PI / 2;
        mesh(u.box, c, spine, 0.06, 0.38, 0.11, 0.06, 0.22, 0.02);
        break;
      case 'chain': { const gold = mat('#ffcc33', 0.2, 0.95); const ch = mesh(u.chain, gold, spine, 0, 0.45, 0.05, 1, 1.3, 1); ch.rotation.x = 1.25; mesh(u.sphereLo, gold, spine, 0, 0.35, 0.113, 0.02); break; }
      default: break;
    }
  }

  // ---------------- موديل بشري حقيقي (glb) ----------------
  buildReal(tpl) {
    const g = skeletonClone(tpl.template);
    this.body.add(g);
    const a = this.app, cfg = tpl.cfg;
    const re = (k, def) => new RegExp((cfg.materials && cfg.materials[k]) || def, 'i');
    const tint = [[re('top', 'top|shirt|jacket|hoodie|torso|upper'), a.topColor], [re('bottom', 'bottom|pant|jean|trouser|lower|leg'), a.bottomColor], [re('shoes', 'shoe|boot|feet|sneaker'), a.shoesColor], [re('hair', 'hair'), a.hairColor], [re('skin', 'skin|body|head|face'), a.skin]];
    let handR = null, head = null;
    g.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const out = mats.map(m => {
          const hit = tint.find(([r]) => r.test(m.name || '') || r.test(o.name || ''));
          if (!hit) return m;
          const c = m.clone(); c.color.set(hit[1]); c.userData.own = true; return c;
        });
        o.material = Array.isArray(o.material) ? out : out[0];
      }
      if (o.isBone) {
        if (!handR && /right.?hand$|hand_?r$|r_?hand$|mixamorig:?righthand/i.test(o.name)) handR = o;
        if (!head && /^(mixamorig:?)?head$|head_?bone/i.test(o.name)) head = o;
      }
    });
    this.mixer = new THREE.AnimationMixer(g);
    this.actions = {};
    for (const clip of tpl.animations) {
      const n = clip.name.toLowerCase();
      for (const k of ['idle', 'walk', 'run', 'jump', 'dance', 'sit', 'wave', 'drive', 'swim', 'die', 'down']) {
        if (n.includes(k) && !this.actions[k]) this.actions[k] = this.mixer.clipAction(clip);
      }
    }
    this.currentAction = null;
    this.real = { group: g, handR: handR || g, head, attachScale: cfg.attachScale || 1 };
    this.eyes = [];
    this.parts = null;
  }

  updateReal(dt, anim, speed) {
    const map = { run: 'run', walk: 'walk', jump: 'jump', dance: 'dance', sit: 'sit', drive: 'sit', ride: 'sit', wave: 'wave', swim: 'swim', down: 'down' };
    let key = map[anim] || 'idle';
    if (!this.actions[key]) key = key === 'run' && this.actions.walk ? 'walk' : key === 'down' && this.actions.die ? 'die' : 'idle';
    const act = this.actions[key];
    if (act && act !== this.currentAction) {
      act.reset().fadeIn(0.2).play();
      if (this.currentAction) this.currentAction.fadeOut(0.2);
      this.currentAction = act;
    }
    if (act && (key === 'walk' || key === 'run')) act.timeScale = Math.max(0.6, Math.min(1.6, speed / (key === 'run' ? 8 : 4.5)));
    this.mixer.update(dt);
    const lying = anim === 'down' && !this.actions.down && !this.actions.die;
    this.body.rotation.x += ((lying ? -Math.PI / 2 : 0) - this.body.rotation.x) * Math.min(1, dt * 8);
    this.body.position.y = lying ? 0.15 : (anim === 'drive' || anim === 'ride') ? -0.3 : 0;
  }

  // ---------- فقاعة الشات ----------
  say(text, kind) {
    if (!this.bubble) {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 170;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.scale.set(2.3, 2.3 * 170 / 512, 1);
      sp.position.y = 2.75;
      sp.renderOrder = 11;
      this.root.add(sp);
      this.bubble = { sprite: sp, canvas, tex };
    }
    const { canvas, tex, sprite } = this.bubble;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 170);
    ctx.font = `${kind === 'action' ? 'italic ' : ''}bold 34px ${FONT}`;
    ctx.direction = 'rtl'; ctx.textAlign = 'center';
    const lines = wrapLines(ctx, kind === 'action' ? `* ${text} *` : text, 450, 3);
    const lh = 40, h = lines.length * lh + 30;
    const w = Math.min(500, Math.max(...lines.map(l => ctx.measureText(l).width)) + 44);
    const y0 = 150 - h;
    roundRect(ctx, (512 - w) / 2, y0, w, h, 22);
    ctx.fillStyle = kind === 'action' ? 'rgba(60,30,90,0.85)' : 'rgba(255,255,255,0.94)';
    ctx.fill();
    ctx.beginPath(); ctx.moveTo(246, y0 + h); ctx.lineTo(266, y0 + h); ctx.lineTo(256, y0 + h + 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = kind === 'action' ? '#f3d9ff' : '#1d2333';
    lines.forEach((l, i) => ctx.fillText(l, 256, y0 + 42 + i * lh));
    tex.needsUpdate = true;
    sprite.visible = true;
    sprite.material.opacity = 1;
    this.bubbleT = 6 + Math.min(4, text.length / 25);
  }

  // ---------- الأنيميشن ----------
  update(dt, anim, speed) {
    this.time += dt;
    if (this.real) { this.updateReal(dt, anim, speed); this.updateBubble(dt); return; }
    const t = this.time;
    const P = {
      legL: 0, legR: 0, legLz: 0, legRz: 0, kneeL: 0, kneeR: 0, armLx: 0, armRx: 0, armLz: 0.1, armRz: -0.1,
      elbowL: -0.12, elbowR: -0.12, spineX: 0, spineY: 0, headX: 0, headY: 0, bodyY: 0, bodyX: 0,
    };
    const breathe = Math.sin(t * 2) * 0.02;
    switch (anim) {
      case 'walk': case 'run': {
        const run = anim === 'run';
        this.phase += dt * (run ? 11 : 7.5) * Math.max(0.5, Math.min(1.3, speed / (run ? 9 : 5)));
        const ph = this.phase, A = run ? 0.95 : 0.6;
        P.legL = Math.sin(ph) * A; P.legR = -Math.sin(ph) * A;
        P.kneeL = Math.max(0, -Math.cos(ph)) * A * 1.4 + 0.1;
        P.kneeR = Math.max(0, Math.cos(ph)) * A * 1.4 + 0.1;
        P.armLx = -Math.sin(ph) * A * 0.85; P.armRx = Math.sin(ph) * A * 0.85;
        P.elbowL = P.elbowR = run ? -1.2 : -0.35;
        P.bodyY = Math.abs(Math.sin(ph)) * (run ? 0.07 : 0.035);
        P.spineX = run ? 0.22 : 0.05; P.spineY = Math.sin(ph) * 0.08;
        break;
      }
      case 'jump': P.legL = -0.6; P.legR = -0.15; P.kneeL = 1.1; P.kneeR = 0.6; P.armLz = 0.9; P.armRz = -0.9; P.armLx = -0.3; P.armRx = -0.3; P.spineX = 0.1; break;
      case 'swim': {
        this.phase += dt * 5; const ph = this.phase;
        P.bodyX = 1.2; P.armLx = -Math.PI + Math.sin(ph); P.armRx = -Math.PI - Math.sin(ph); P.armLz = 0.4; P.armRz = -0.4;
        P.legL = Math.sin(ph * 2) * 0.35; P.legR = -Math.sin(ph * 2) * 0.35; P.headX = -0.9;
        break;
      }
      case 'drive': P.bodyY = -0.47; P.legL = P.legR = -1.45; P.kneeL = P.kneeR = 1.35; P.armLx = P.armRx = -1.05; P.armLz = -0.15; P.armRz = 0.15; P.elbowL = P.elbowR = -0.55; break;
      case 'ride': P.bodyY = -0.36; P.legL = P.legR = -1.05; P.legLz = 0.32; P.legRz = -0.32; P.kneeL = P.kneeR = 1.55; P.armLx = P.armRx = -1.2; P.armLz = 0.2; P.armRz = -0.2; P.elbowL = P.elbowR = -0.35; P.spineX = 0.32; break;
      case 'down': P.bodyX = -Math.PI / 2; P.bodyY = -0.86; P.armLz = 1.2; P.armRz = -1.0; P.legLz = 0.15; P.legRz = -0.15; P.headY = 0.4; break;
      case 'eat': P.armRx = -0.9; P.elbowR = -2.1 + Math.sin(t * 5) * 0.25; P.armRz = 0.25; P.headX = 0.08; break;
      case 'handsup': P.armLz = 2.75; P.armRz = -2.75; P.elbowL = P.elbowR = -0.35; P.headX = 0.05; break;
      case 'cuffed': P.armLx = P.armRx = 0.45; P.armLz = -0.15; P.armRz = 0.15; P.elbowL = P.elbowR = -0.7; P.headX = 0.15; break;
      case 'wave': P.armRz = -2.55 + Math.sin(t * 9) * 0.3; P.elbowR = -0.25; P.headY = -0.15; break;
      case 'dance': {
        const b = Math.sin(t * 7);
        P.bodyY = Math.abs(b) * 0.09; P.spineY = Math.sin(t * 3.5) * 0.45;
        P.armLz = 1.9 + Math.sin(t * 7) * 0.6; P.armRz = -1.9 + Math.sin(t * 7) * 0.6; P.elbowL = P.elbowR = -0.9;
        P.legL = Math.max(0, b) * -0.5; P.legR = Math.max(0, -b) * -0.5; P.kneeL = Math.max(0, b) * 0.9; P.kneeR = Math.max(0, -b) * 0.9; P.headX = Math.sin(t * 7) * 0.12;
        break;
      }
      case 'sit': P.bodyY = -0.77; P.legL = P.legR = -1.45; P.kneeL = 0.3; P.kneeR = 0.45; P.armLx = P.armRx = -0.6; P.elbowL = P.elbowR = -0.3; P.spineX = -0.08; break;
      case 'clap': { const c = Math.sin(t * 13); P.armLx = P.armRx = -1.25; P.armLz = -0.15 - c * 0.18; P.armRz = 0.15 + c * 0.18; P.elbowL = P.elbowR = -0.75; break; }
      case 'cheer': { const b = Math.abs(Math.sin(t * 6)); P.armLz = 2.7 + b * 0.2; P.armRz = -2.7 - b * 0.2; P.bodyY = b * 0.12; P.kneeL = P.kneeR = (1 - b) * 0.4; P.legL = P.legR = -(1 - b) * 0.2; break; }
      case 'think': P.armRx = -0.55; P.elbowR = -2.3; P.armRz = 0.25; P.armLx = -0.5; P.elbowL = -1.5; P.armLz = -0.35; P.headX = 0.12; P.headY = Math.sin(t * 0.8) * 0.2; break;
      case 'pose': P.armLz = 0.15; P.armRz = -0.15; P.headY = Math.sin(t * 0.6) * 0.15; P.spineY = Math.sin(t * 0.4) * 0.08; break;
      default: P.armLz = 0.1 + Math.sin(t * 1.3) * 0.02; P.armRz = -0.1 - Math.sin(t * 1.3) * 0.02; P.spineX = breathe * 0.5; P.headY = Math.sin(t * 0.5) * 0.12;
    }
    if (this.weaponId && !['down', 'drive', 'ride', 'swim', 'sit', 'handsup', 'cuffed'].includes(anim)) {
      P.armRx = -1.45; P.armRz = 0.06; P.elbowR = -0.05;
      if (this.weaponId === 'rifle') { P.armLx = -1.3; P.armLz = -0.5; P.elbowL = -0.55; }
      if (this.recoil > 0) { P.armRx += this.recoil * 0.3; this.recoil = Math.max(0, this.recoil - dt * 8); }
    }
    const k = 1 - Math.exp(-dt * 14);
    const cur = this.pose;
    for (const key in P) cur[key] = cur[key] === undefined ? P[key] : cur[key] + (P[key] - cur[key]) * k;
    const p = this.parts;
    p.legL.rotation.x = cur.legL; p.legR.rotation.x = cur.legR;
    p.legL.rotation.z = cur.legLz; p.legR.rotation.z = cur.legRz;
    p.kneeL.rotation.x = cur.kneeL; p.kneeR.rotation.x = cur.kneeR;
    p.armL.rotation.x = cur.armLx; p.armR.rotation.x = cur.armRx;
    p.armL.rotation.z = cur.armLz; p.armR.rotation.z = cur.armRz;
    p.elbowL.rotation.x = cur.elbowL; p.elbowR.rotation.x = cur.elbowR;
    p.spine.rotation.x = cur.spineX; p.spine.rotation.y = cur.spineY;
    p.head.rotation.x = cur.headX; p.head.rotation.y = cur.headY;
    this.body.rotation.x = cur.bodyX;
    this.body.position.y = cur.bodyY + (1 - Math.cos(cur.bodyX));
    this.body.position.z = -Math.sin(cur.bodyX);
    p.spine.scale.y = 1 + breathe * 0.3;
    // رمش العين
    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 1 : 0;
    if (this.blinkT < 0) this.blinkT = 2.5 + Math.random() * 3.5;
    for (const e of this.eyes) { const lid = e.userData.lid; if (lid) lid.rotation.x = blink ? 0.95 : -0.55; }
    // الصوابع: مقفولة على السلاح، نص مقفولة وهي مرتاحة، مفرودة في السلام
    if (p.hands) {
      const grip = this.weaponId && !['down', 'swim', 'handsup'].includes(anim);
      for (const h of p.hands) {
        let c = anim === 'wave' || anim === 'handsup' || anim === 'cheer' ? 0.05 : anim === 'drive' || anim === 'ride' || anim === 'cuffed' ? 1.1 : 0.32;
        if (grip && (h.side === -1 || this.weaponId === 'rifle')) c = 1.25;
        this.setHandCurl(h, c);
      }
    }
    this.updateBubble(dt);
  }

  updateBubble(dt) {
    if (this.bubble && this.bubble.sprite.visible) {
      this.bubbleT -= dt;
      if (this.bubbleT < 1) this.bubble.sprite.material.opacity = Math.max(0, this.bubbleT);
      if (this.bubbleT <= 0) this.bubble.sprite.visible = false;
    }
  }

  setLabelVisible(v) { if (this.label) this.label.sprite.visible = v; }

  dispose() {
    if (this.label) { this.label.tex.dispose(); this.label.sprite.material.dispose(); }
    if (this.bubble) { this.bubble.tex.dispose(); this.bubble.sprite.material.dispose(); }
    this.root.traverse(o => { if (o.isMesh && o.material && o.material.userData && o.material.userData.own) o.material.dispose(); });
    disposeMerged(this.root);
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

// ======================= صور اللبس (Thumbnails) =======================
// بنرسم كل قطعة على مانيكان في رندرر صغير ونطلعها صورة للكروت
let thumbR = null, thumbScene = null, thumbCam = null, thumbChar = null;
const thumbCache = new Map();
const SLOT_VIEW = {
  top: { y: 1.3, d: 1.35 }, bottom: { y: 0.6, d: 1.6 }, shoes: { y: 0.1, d: 0.75 },
  hat: { y: 1.72, d: 0.6 }, glasses: { y: 1.66, d: 0.42 }, extra: { y: 1.25, d: 1.5 },
};
export function clothThumb(item, colors) {
  const c = S.CLOTHES[item];
  if (!c) return '';
  const key = item + JSON.stringify(colors || {});
  if (thumbCache.has(key)) return thumbCache.get(key);
  try {
    if (!thumbR) {
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 160;
      thumbR = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbR.setPixelRatio(1); thumbR.setSize(160, 160, false);
      thumbR.toneMapping = THREE.ACESFilmicToneMapping;
      thumbScene = new THREE.Scene();
      thumbScene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.6));
      const key2 = new THREE.DirectionalLight(0xffffff, 2.2); key2.position.set(1.5, 3, 2.5); thumbScene.add(key2);
      thumbCam = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
    }
    const base = Object.assign({}, S.DEFAULT_CHARACTER, { name: 'm', skin: '#d9d4cc', hair: 'bald', body: c.female ? 'female' : 'male', top: 'tank', topColor: '#e8e6e1', bottom: 'shorts', bottomColor: '#d0cec8', shoes: 'sandals', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' }, colors || {});
    base[c.slot] = item;
    if (c.slot === 'top' && (item === 'dress' || item === 'floral')) base.bottom = 'shorts';
    if (thumbChar) { thumbScene.remove(thumbChar.root); thumbChar.dispose(); }
    thumbChar = new Character(base, { label: false });
    thumbChar.update(0.016, 'pose', 0);
    thumbChar.root.rotation.y = c.slot === 'extra' && item === 'backpack' ? Math.PI * 0.8 : 0.35;
    thumbScene.add(thumbChar.root);
    const v = SLOT_VIEW[c.slot];
    thumbCam.position.set(0.25 * v.d, v.y + 0.05, v.d);
    thumbCam.lookAt(0, v.y, 0);
    thumbR.render(thumbScene, thumbCam);
    const url = thumbR.domElement.toDataURL('image/png');
    thumbCache.set(key, url);
    return url;
  } catch (e) { return ''; }
}
