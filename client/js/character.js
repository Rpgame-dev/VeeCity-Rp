// الشخصية 3D: جسم بشري بنسب واقعية + وش بتفاصيل + شعر + لبس 3D بخامات قماش + أنيميشن
// لو فيه موديل بشري حقيقي (glb بحركات) في assets/manifest.json بيتستخدم بداله
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './graphics.js';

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
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: opts.rough || 0.85, sheen: 0.7, sheenRoughness: 0.75, sheenColor: lighter(color, 0.35), map: opts.map || null, side: opts.side || THREE.FrontSide });
    if (opts.clearcoat) { m.clearcoat = opts.clearcoat; m.clearcoatRoughness = 0.4; }
    return m;
  });
}
function skinMat(color) { return cached('skin|' + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, sheen: 0.25, sheenColor: lighter(color, 0.5), sheenRoughness: 0.6 })); }
function hairMat(color) { return cached('hair|' + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, sheen: 1, sheenColor: lighter(color, 0.45), sheenRoughness: 0.35 })); }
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
  } else { // denim / knit: نسيج رمادي بيتضرب في لون القطعة
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) for (let i = 0; i < 128; i += 2) {
      const v = kind === 'knit' ? 200 + ((Math.floor(i / 4) + Math.floor(y / 3)) % 2) * 40 : 190 + R() * 60 + ((i + y) % 4 === 0 ? -30 : 0);
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, y, 2, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(kind === 'floral' ? 3 : 2, kind === 'floral' ? 2 : 2);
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
  const pts = prof.map(([r, y]) => new THREE.Vector2(r === 0 ? 0.0001 : r + grow, y + (y > 0.55 ? grow * 0.4 : 0)));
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
    neck: new THREE.CylinderGeometry(0.05, 0.058, 0.14, 14),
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
  });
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
    const knitTop = top === 'cardigan';
    const topMap = top === 'camo' ? pattern('camo') : top === 'floral' ? pattern('floral') : top === 'denim' ? pattern('denim') : knitTop ? pattern('knit') : null;
    const topCol = top === 'camo' || top === 'floral' ? '#ffffff' : a.topColor;
    const topM = top === 'leather' ? fabric(a.topColor, { rough: 0.35, clearcoat: 0.6 }) : fabric(topCol, { map: topMap, rough: top === 'puffer' || top === 'vest' || top === 'bomber' ? 0.55 : 0.85 });
    const topDark = fabric(shade(a.topColor, 0.72));
    const botMap = bottom === 'pleated' ? pattern('plaid', a.bottomColor) : bottom === 'jeans' || bottom === 'skinny' ? pattern('denim') : null;
    const botM = fabric(bottom === 'pleated' ? '#ffffff' : a.bottomColor, { map: botMap, rough: 0.9 });
    const shoeM = a.shoes === 'formal' ? mat(a.shoesColor, 0.22, 0.2) : fabric(a.shoesColor, { rough: 0.6 });
    const white = fabric('#f4f4f2'), sole = mat('#f2f2f0', 0.7), darkSole = mat('#2a2522', 0.8);
    const isDress = top === 'dress' || top === 'floral';
    const sw = female ? 1.06 : 1.18;

    // ---- الحوض والرجلين ----
    const pelvis = new THREE.Group(); pelvis.position.y = 0.92; this.body.add(pelvis);
    mesh(u.pelvis, isDress ? topM : botM, pelvis, 0, 0.02, 0, female ? 1.13 : 1.06, 0.62, 0.74);
    const longPants = !isDress && ['jeans', 'pants', 'joggers', 'cargo', 'skinny'].includes(bottom);
    if (longPants || bottom === 'shorts') mesh(u.cylOpen, mat('#3b2a1e', 0.5), pelvis, 0, 0.09, 0, female ? 0.163 : 0.16, 0.035, 0.115);
    const tight = bottom === 'skinny' ? 0.9 : 1;
    const legs = [];
    for (const side of [1, -1]) {
      const leg = new THREE.Group(); leg.position.set(0.09 * side, -0.02, 0); pelvis.add(leg);
      mesh(limb(0.4, female ? 0.088 : 0.085, 0.06), skin, leg, 0, 0, 0);
      const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
      mesh(limb(0.39, 0.06, 0.04), skin, knee, 0, 0, 0);
      const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
      if (longPants) {
        mesh(limb(0.41, 0.098 * tight, 0.072 * tight), botM, leg, 0, 0.01, 0);
        mesh(limb(0.37, 0.072 * tight, 0.056 * tight), botM, knee, 0, 0.0, 0);
        if (bottom === 'jeans') mesh(u.cuff, fabric(shade(a.bottomColor, 1.3), { map: pattern('denim') }), knee, 0, -0.38, 0, 1.25, 1.25, 1.4).rotation.x = Math.PI / 2;
        if (bottom === 'joggers') {
          mesh(u.cuff, botM, knee, 0, -0.39, 0, 1.15, 1.15, 1.8).rotation.x = Math.PI / 2;
          mesh(u.box, white, leg, 0.092 * side, -0.2, 0, 0.012, 0.4, 0.03);
          mesh(u.box, white, knee, 0.07 * side, -0.18, 0, 0.012, 0.34, 0.03);
        }
        if (bottom === 'cargo') mesh(u.box, fabric(shade(a.bottomColor, 0.85)), leg, 0.095 * side, -0.27, 0.01, 0.03, 0.13, 0.11);
      } else if (bottom === 'shorts' && !isDress) mesh(limb(0.2, 0.1, 0.09), botM, leg, 0, 0.01, 0);
      // الجزمة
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
        const high = sh === 'hightops';
        mesh(u.box, shoeM, foot, 0, -0.005, 0.035, 0.115, 0.08, 0.24);
        mesh(u.sphereLo, shoeM, foot, 0, -0.008, 0.13, 0.058, 0.045, 0.065);
        mesh(u.box, sole, foot, 0, -0.05, 0.035, 0.122, 0.035, 0.27);
        mesh(u.box, white, foot, 0, 0.038, 0.075, 0.045, 0.012, 0.11);
        if (high) mesh(u.cyl, shoeM, knee, 0, -0.37, 0, 0.066, 0.12, 0.066);
      }
      legs.push({ leg, knee });
    }
    if (isDress) mesh(u.dress, fabric(top === 'floral' ? '#ffffff' : a.topColor, { map: top === 'floral' ? pattern('floral') : null, side: THREE.DoubleSide }), pelvis, 0, 0.08, 0);
    else if (bottom === 'skirt') mesh(u.skirt, fabric(a.bottomColor, { side: THREE.DoubleSide }), pelvis, 0, 0.08, 0);
    else if (bottom === 'pleated') mesh(u.pleated, fabric('#ffffff', { map: pattern('plaid', a.bottomColor), side: THREE.DoubleSide }), pelvis, 0, 0.08, 0);

    // ---- الجسم الفوقاني ----
    const spine = new THREE.Group(); spine.position.y = 0.95; this.body.add(spine);
    mesh(torsoGeo(female), skin, spine, 0, 0, 0, sw, 1, 0.66);
    mesh(u.neck, skin, spine, 0, 0.57, 0.005);
    const shell = (m, grow = 0.012, zs = 0.66) => mesh(torsoGeo(female, grow), m, spine, 0, 0, 0, sw, 1, zs + grow * 0.6);
    let sleeve = 'none', sleeveM = topM, sleeveK = 1;
    const openFront = (inner, lapel) => {
      shell(inner, 0.01);
      mesh(torsoGeo(female, 0.022), topM, spine, 0, 0, -0.012, sw, 1, 0.6);
      for (const s of [1, -1]) {
        mesh(u.box, topM, spine, 0.085 * s * sw, 0.24, 0.103, 0.1 * sw, 0.56, 0.035);
        if (lapel) { const lp = mesh(u.box, topDark, spine, 0.055 * s, 0.43, 0.118, 0.045, 0.17, 0.012); lp.rotation.z = -0.35 * s; }
      }
    };
    switch (top) {
      case 'tshirt': shell(topM); sleeve = 'short'; mesh(u.torus, topDark, spine, 0, 0.555, 0.0, 0.07, 0.07, 0.07).rotation.x = Math.PI / 2; break;
      case 'tank': shell(topM); for (const s of [1, -1]) mesh(u.box, topM, spine, 0.085 * s, 0.5, 0.05, 0.03, 0.09, 0.02); break;
      case 'dress': case 'floral': shell(topM); if (top === 'floral') for (const s of [1, -1]) mesh(u.box, topM, spine, 0.085 * s, 0.5, 0.05, 0.025, 0.09, 0.02); break;
      case 'shirt':
        shell(topM); sleeve = 'long';
        for (const s of [1, -1]) { const c = mesh(u.box, topM, spine, 0.04 * s, 0.55, 0.07, 0.07, 0.03, 0.05); c.rotation.z = 0.5 * s; }
        for (let i = 0; i < 4; i++) mesh(u.sphereLo, white, spine, 0, 0.14 + i * 0.09, 0.106 + (i > 2 ? 0.004 : 0), 0.008);
        mesh(u.box, topDark, spine, 0.07, 0.38, 0.11, 0.05, 0.05, 0.01);
        break;
      case 'hoodie':
        shell(topM, 0.018); sleeve = 'long'; sleeveK = 1.08;
        mesh(u.hood, topDark, spine, 0, 0.54, -0.07).rotation.x = Math.PI / 2 - 0.5;
        mesh(u.box, topDark, spine, 0, 0.12, 0.11, 0.18, 0.09, 0.025);
        for (const s of [1, -1]) mesh(u.cyl, white, spine, 0.03 * s, 0.42, 0.112, 0.005, 0.14, 0.005);
        break;
      case 'vest':
        shell(white); sleeve = 'short'; sleeveM = white;
        mesh(torsoGeo(female, 0.03), topM, spine, 0, 0, 0, sw, 1, 0.72);
        for (let i = 0; i < 3; i++) mesh(u.torus, topDark, spine, 0, 0.13 + i * 0.13, 0, 0.16 * sw, 0.16 * 0.85, 0.12).rotation.x = Math.PI / 2;
        break;
      case 'puffer': case 'bomber': {
        const puffy = top === 'puffer';
        mesh(torsoGeo(female, puffy ? 0.035 : 0.022), topM, spine, 0, 0, 0, sw, 1, puffy ? 0.74 : 0.7); sleeve = 'long'; sleeveK = puffy ? 1.3 : 1.15;
        if (puffy) for (let i = 0; i < 4; i++) mesh(u.torus, topM, spine, 0, 0.08 + i * 0.12, 0, 0.165 * sw, 0.17 * 0.82, 0.15).rotation.x = Math.PI / 2;
        else { mesh(u.cylOpen, mat('#222222', 0.8), spine, 0, -0.03, 0, 0.152 * sw, 0.06, 0.105); mesh(u.box, topDark, spine, -0.08, 0.3, 0.12, 0.06, 0.015, 0.01); }
        mesh(u.cyl, puffy ? topM : mat('#222222', 0.8), spine, 0, 0.56, 0, 0.085, 0.08, 0.075);
        mesh(u.box, mat('#cccccc', 0.3, 0.8), spine, 0, 0.27, puffy ? 0.13 : 0.118, 0.007, 0.52, 0.005);
        break;
      }
      case 'varsity': {
        shell(white, 0.008);
        openFront(white, false);
        sleeve = 'long'; sleeveM = fabric('#f2f0ea'); sleeveK = 1.08;
        for (let i = 0; i < 4; i++) mesh(u.sphereLo, mat('#ffffff', 0.4), spine, 0.075, 0.12 + i * 0.1, 0.123, 0.009);
        mesh(u.cylOpen, fabric('#f2f0ea'), spine, 0, -0.03, 0, 0.152 * sw, 0.05, 0.106);
        mesh(u.cylOpen, topM, spine, 0, -0.03, 0, 0.153 * sw, 0.015, 0.107);
        break;
      }
      case 'denim': case 'cardigan': case 'jacket': case 'leather': case 'suit': case 'coat': case 'camo': {
        const inner = top === 'suit' ? white : top === 'coat' ? fabric('#e7e1d6') : top === 'cardigan' ? fabric('#f4f1ea') : fabric('#f1efe8');
        openFront(inner, top !== 'cardigan');
        sleeve = 'long'; sleeveK = 1.05;
        if (top === 'suit') { mesh(u.box, mat('#a3171f', 0.5), spine, 0, 0.32, 0.112, 0.035, 0.22, 0.012); mesh(u.box, white, spine, -0.1 * sw, 0.4, 0.122, 0.04, 0.025, 0.01); }
        if (top === 'leather') mesh(u.box, mat('#c9cdd2', 0.3, 0.9), spine, 0.03, 0.27, 0.122, 0.007, 0.45, 0.005);
        if (top === 'denim' || top === 'camo') for (const s of [1, -1]) { mesh(u.box, topDark, spine, 0.085 * s, 0.38, 0.122, 0.07, 0.07, 0.01); mesh(u.sphereLo, mat('#c9a24a', 0.3, 0.8), spine, 0.085 * s, 0.4, 0.128, 0.007); }
        if (top === 'cardigan') for (let i = 0; i < 4; i++) mesh(u.sphereLo, mat('#8a6a3a', 0.4), spine, 0.05, 0.1 + i * 0.1, 0.124, 0.008);
        if (top === 'coat') { mesh(u.coatTail, fabric(a.topColor, { side: THREE.DoubleSide }), pelvis, 0, 0.12, 0); mesh(u.cylOpen, topDark, spine, 0, 0.06, 0, 0.17 * sw, 0.05, 0.12); }
        break;
      }
      default: shell(topM); sleeve = 'short';
    }

    // ---- الراس والوش ----
    const head = new THREE.Group(); head.position.y = 0.6; spine.add(head);
    mesh(u.sphere, skin, head, 0, 0.115, -0.005, 0.112, 0.128, 0.118);          // الجمجمة
    mesh(u.sphere, skin, head, 0, 0.06, 0.02, female ? 0.085 : 0.092, 0.075, 0.09); // الفك
    mesh(u.sphereLo, skin, head, 0.06, 0.08, 0.06, 0.035, 0.035, 0.035);          // خدود
    mesh(u.sphereLo, skin, head, -0.06, 0.08, 0.06, 0.035, 0.035, 0.035);
    const nose = mesh(u.cone, skin, head, 0, 0.098, 0.118, 0.016, 0.05, 0.02); nose.rotation.x = Math.PI / 2 - 0.35;
    mesh(u.sphereLo, skin, head, 0, 0.08, 0.124, 0.014, 0.011, 0.012);
    const lip = cached('lip' + female + a.skin, () => new THREE.MeshPhysicalMaterial({ color: female ? '#c0505f' : shade(a.skin, 0.72), roughness: 0.35, clearcoat: female ? 0.5 : 0 }));
    mesh(u.sphereLo, lip, head, 0, 0.055, 0.108, 0.026, 0.007, 0.012);
    mesh(u.sphereLo, lip, head, 0, 0.044, 0.105, 0.022, 0.008, 0.011);
    mesh(u.sphereLo, skin, head, 0.112, 0.105, -0.01, 0.014, 0.03, 0.022);        // ودان
    mesh(u.sphereLo, skin, head, -0.112, 0.105, -0.01, 0.014, 0.03, 0.022);
    const eyeW = mat('#f6f6f4', 0.25);
    const irisCol = ['#5b3a1e', '#3d2614', '#6b8e23', '#2e6da4', '#7a5230'][Math.floor(S.hash2(a.name.length + 3, (a.skin || '').length) * 5)];
    const iris = mat(irisCol, 0.3), pupil = mat('#0b0b0b', 0.2);
    const browM = hairMat(shade(a.hairColor, 0.85));
    this.eyes = [];
    for (const side of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(0.04 * side, 0.122, 0.095); head.add(eg);
      mesh(u.sphere, eyeW, eg, 0, 0, 0, 0.019, female ? 0.016 : 0.014, 0.012);
      mesh(u.sphereLo, iris, eg, 0, 0, 0.009, 0.0095, 0.0095, 0.004);
      mesh(u.sphereLo, pupil, eg, 0, 0, 0.0115, 0.0045, 0.0045, 0.002);
      const lid = new THREE.Group(); eg.add(lid);
      mesh(u.sphere, skin, lid, 0, 0.006, 0.0, 0.021, 0.012, 0.014);
      if (female) mesh(u.box, mat('#111111', 0.6), lid, 0.004 * side, 0.006, 0.013, 0.03, 0.003, 0.002);
      eg.userData.lid = lid;
      const br = mesh(u.box, browM, head, 0.042 * side, 0.152, 0.104, 0.034, female ? 0.005 : 0.008, 0.01);
      br.rotation.z = -0.15 * side;
      this.eyes.push(eg);
    }
    this.buildHair(head, hairMat(a.hairColor), u, a);
    this.buildHeadwear(head, u, a);

    // ---- الدراعات ----
    const arms = [];
    for (const side of [1, -1]) {
      const arm = new THREE.Group(); arm.position.set((female ? 0.17 : 0.2) * side, 0.47, 0); spine.add(arm);
      mesh(u.sphereLo, sleeve === 'none' ? skin : sleeveM, arm, 0, 0.0, 0, 0.062 * sleeveK, 0.06, 0.06 * sleeveK);
      mesh(limb(0.28, 0.054, 0.044), skin, arm, 0, 0, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.3; arm.add(elbow);
      mesh(limb(0.25, 0.043, 0.033), skin, elbow, 0, 0, 0);
      const hand = new THREE.Group(); hand.position.y = -0.27; elbow.add(hand);
      mesh(u.sphere, skin, hand, 0, -0.01, 0, 0.032, 0.045, 0.018);
      mesh(limb(0.045, 0.012, 0.01, 8), skin, hand, 0.026 * side, 0.005, 0.012).rotation.z = 0.5 * side;
      if (sleeve === 'short') mesh(u.shortSleeve, sleeveM, arm, 0, -0.07, 0, 1.0, 1, 1.0);
      else if (sleeve === 'long') {
        mesh(limb(0.29, 0.064 * sleeveK, 0.054 * sleeveK), sleeveM, arm, 0, 0.005, 0);
        mesh(limb(0.23, 0.054 * sleeveK, 0.046 * sleeveK), sleeveM, elbow, 0, 0.0, 0);
        const cuffM = top === 'varsity' ? topM : top === 'bomber' || top === 'puffer' ? (top === 'bomber' ? mat('#222222', 0.8) : topM) : topDark;
        mesh(u.cuff, cuffM, elbow, 0, -0.225, 0, 1.0 * sleeveK, 1.0 * sleeveK, 1.6).rotation.x = Math.PI / 2;
      }
      if (side === 1 && a.extra === 'watch') mesh(u.cyl, mat(a.extraColor, 0.3, 0.7), elbow, 0, -0.2, 0, 0.042, 0.03, 0.042);
      if (side === 1 && a.extra === 'handbag') {
        const bagM = fabric(a.extraColor, { rough: 0.4, clearcoat: 0.4 });
        mesh(u.box, bagM, elbow, 0.08, -0.17, 0, 0.06, 0.16, 0.22);
        mesh(u.torus, bagM, elbow, 0.05, -0.04, 0, 0.07, 0.09, 0.07).rotation.y = Math.PI / 2;
      }
      arms.push({ arm, elbow, hand });
    }
    this.buildExtra(spine, u, a);
    this.parts = { pelvis, spine, head, legL: legs[0].leg, kneeL: legs[0].knee, legR: legs[1].leg, kneeR: legs[1].knee, armL: arms[0].arm, elbowL: arms[0].elbow, armR: arms[1].arm, elbowR: arms[1].elbow };
  }

  buildHair(head, hairM, u, a) {
    const hg = new THREE.Group(); hg.position.y = 0.115; head.add(hg);
    const cap = (sc = 1) => { const c = mesh(u.hairCap, hairM, hg, 0, 0.012, -0.01, 1.0 * sc, 1.04 * sc, 1.08 * sc); c.rotation.x = -0.32; return c; };
    const hatOn = a.hat && a.hat !== 'nohat';
    let style = a.hair;
    if (hatOn && ['afro', 'spiky', 'mohawk', 'bun'].includes(style)) style = 'short';
    const clump = (x, y, z, len, r, rx, rz) => { const m = mesh(limb(len, r, r * 0.55, 10), hairM, hg, x, y, z); m.rotation.set(rx, 0, rz); return m; };
    switch (style) {
      case 'short':
        cap();
        for (let i = -2; i <= 2; i++) mesh(u.sphereLo, hairM, hg, i * 0.025, 0.085, 0.09, 0.026, 0.018, 0.022);
        break;
      case 'long': {
        cap(1.02);
        // خصل شعر طويلة على الضهر والجناب
        for (let i = 0; i < 7; i++) {
          const ang = Math.PI * (0.5 + i / 6);
          const x = Math.cos(ang) * 0.1, z = Math.sin(ang) * 0.085 - 0.02;
          clump(x, 0.02, z, 0.3 + (i % 2) * 0.04, 0.045, -0.12 - (z < -0.05 ? 0.1 : 0), x * 1.2);
        }
        for (const s of [1, -1]) { clump(0.1 * s, 0.03, 0.04, 0.26, 0.032, 0.05, 0.16 * s); clump(0.085 * s, 0.07, 0.07, 0.22, 0.026, 0.12, 0.25 * s); }
        mesh(u.sphereLo, hairM, hg, 0.04, 0.08, 0.095, 0.06, 0.025, 0.03).rotation.z = -0.3;
        break;
      }
      case 'ponytail':
        cap();
        mesh(u.sphereLo, hairM, hg, 0, 0.02, -0.13, 0.035);
        clump(0, 0.01, -0.15, 0.24, 0.04, -0.35, 0);
        break;
      case 'spiky':
        cap();
        for (let i = 0; i < 11; i++) {
          const ang = (i / 11) * Math.PI * 2, tilt = 0.5;
          const s = mesh(u.cone, hairM, hg, 0, 0, 0, 0.035, 0.12, 0.035);
          const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(tilt), Math.cos(tilt), Math.cos(ang) * Math.sin(tilt) - 0.25).normalize();
          s.position.copy(dir.clone().multiplyScalar(0.12));
          s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        }
        break;
      case 'afro': mesh(u.sphere, hairM, hg, 0, 0.04, -0.025, 0.19, 0.175, 0.19); break;
      case 'bun': cap(); mesh(u.sphere, hairM, hg, 0, 0.13, -0.075, 0.06); break;
      case 'mohawk':
        for (let i = 0; i < 7; i++) {
          const ang = -0.5 + i * 0.36;
          const s = mesh(u.cone, hairM, hg, 0, Math.cos(ang) * 0.12, Math.sin(-ang) * 0.12, 0.02, 0.15, 0.045);
          s.rotation.x = -ang;
        }
        mesh(u.hairCap, mat(shade(a.hairColor, 0.7), 0.9), hg, 0, 0.0, -0.01, 0.97, 0.99, 1.04).rotation.x = -0.32;
        break;
      default: break;
    }
  }

  buildHeadwear(head, u, a) {
    const black = mat('#141414', 0.3, 0.4);
    const hc = a.hatColor || '#222222';
    switch (a.hat) {
      case 'cap': { const m = fabric(hc, { rough: 0.7 }); mesh(u.capTop, m, head, 0, 0.14, -0.005, 1, 1, 1).rotation.x = -0.15; mesh(u.capBrim, m, head, 0, 0.19, 0.08).rotation.x = 0.12; mesh(u.sphereLo, m, head, 0, 0.28, -0.01, 0.012); break; }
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
    if (a.glasses === 'glasses') {
      for (const s of [1, -1]) mesh(u.lens, black, head, 0.04 * s, 0.122, 0.112);
      mesh(u.box, black, head, 0, 0.125, 0.114, 0.026, 0.005, 0.005);
    } else if (a.glasses === 'sunglasses') {
      const gl = cached('sung', () => new THREE.MeshPhysicalMaterial({ color: '#0b0b0b', roughness: 0.05, metalness: 0.6, clearcoat: 1 }));
      for (const s of [1, -1]) mesh(u.sphereLo, gl, head, 0.041 * s, 0.122, 0.112, 0.03, 0.019, 0.008);
      mesh(u.box, black, head, 0, 0.13, 0.115, 0.03, 0.005, 0.005);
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
    for (const e of this.eyes) { const lid = e.userData.lid; if (lid) { lid.scale.y = blink ? 1.8 : 1; lid.position.y = blink ? -0.004 : 0; } }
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
