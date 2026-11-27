// الشخصية 3D: جسم + لبس 3D حقيقي (طبقات فوق الجسم) + سلاح في الإيد + أنيميشن + اسم فوق الراس
import * as THREE from 'three';

const S = window.SHARED;
const matCache = new Map();
function mat(color, rough = 0.75, metal = 0) {
  const key = color + '|' + rough + '|' + metal;
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); matCache.set(key, m); }
  return m;
}
function ownMat(color, rough = 0.8) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide });
  m.userData.own = true;
  return m;
}
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }
const fadedCache = new Map();
function faded(m) {
  let f = fadedCache.get(m);
  if (!f) { f = m.clone(); f.transparent = true; f.opacity = 0.32; f.depthWrite = false; fadedCache.set(m, f); }
  return f;
}

let G = null;
function geos() {
  if (G) return G;
  G = {
    thigh: new THREE.CapsuleGeometry(0.075, 0.28, 6, 12),
    shin: new THREE.CapsuleGeometry(0.062, 0.3, 6, 12),
    thighS: new THREE.CapsuleGeometry(0.087, 0.27, 6, 14),
    shinS: new THREE.CapsuleGeometry(0.073, 0.29, 6, 14),
    shortS: new THREE.CylinderGeometry(0.09, 0.095, 0.24, 14, 1, true),
    pelvis: new THREE.SphereGeometry(0.15, 20, 14),
    torso: new THREE.CapsuleGeometry(0.16, 0.26, 8, 18),
    torsoS: new THREE.CapsuleGeometry(0.174, 0.26, 8, 20),
    neck: new THREE.CylinderGeometry(0.052, 0.058, 0.12, 12),
    head: new THREE.SphereGeometry(0.125, 28, 20),
    upperArm: new THREE.CapsuleGeometry(0.05, 0.19, 6, 10),
    foreArm: new THREE.CapsuleGeometry(0.045, 0.18, 6, 10),
    upperS: new THREE.CapsuleGeometry(0.061, 0.18, 6, 12),
    foreS: new THREE.CapsuleGeometry(0.056, 0.17, 6, 12),
    shortSleeve: new THREE.CylinderGeometry(0.068, 0.064, 0.15, 12, 1, true),
    cuff: new THREE.TorusGeometry(0.055, 0.014, 6, 14),
    hand: new THREE.SphereGeometry(0.05, 12, 10),
    eyeWhite: new THREE.SphereGeometry(0.023, 12, 10),
    pupil: new THREE.SphereGeometry(0.0135, 10, 8),
    brow: new THREE.BoxGeometry(0.045, 0.009, 0.01),
    mouth: new THREE.BoxGeometry(0.042, 0.009, 0.01),
    nose: new THREE.SphereGeometry(0.016, 8, 6),
    ear: new THREE.SphereGeometry(0.028, 10, 8),
    hairCap: new THREE.SphereGeometry(0.138, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairLong: new THREE.CapsuleGeometry(0.12, 0.2, 6, 16),
    hairAfro: new THREE.SphereGeometry(0.195, 24, 18),
    spike: new THREE.ConeGeometry(0.04, 0.13, 8),
    bun: new THREE.SphereGeometry(0.062, 14, 12),
    tail: new THREE.CapsuleGeometry(0.042, 0.16, 6, 10),
    skirt: new THREE.CylinderGeometry(0.17, 0.3, 0.32, 24, 1, true),
    dress: new THREE.CylinderGeometry(0.17, 0.33, 0.52, 24, 1, true),
    coatTail: new THREE.CylinderGeometry(0.19, 0.27, 0.55, 22, 1, true, -Math.PI * 0.92, Math.PI * 1.84),
    hood: new THREE.TorusGeometry(0.12, 0.045, 10, 20),
    ring: new THREE.TorusGeometry(0.17, 0.03, 8, 24),
    collarRing: new THREE.TorusGeometry(0.062, 0.012, 6, 16),
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(1, 12, 10),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
    cone: new THREE.ConeGeometry(1, 1, 8),
    belt: new THREE.CylinderGeometry(0.162, 0.162, 0.035, 20, 1, true),
    lens: new THREE.TorusGeometry(0.028, 0.006, 8, 18),
    capTop: new THREE.SphereGeometry(0.145, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    capBrim: new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI),
    band: new THREE.TorusGeometry(0.148, 0.014, 8, 24, Math.PI),
    chain: new THREE.TorusGeometry(0.1, 0.008, 6, 28),
  };
  G.skirt.translate(0, -0.16, 0);
  G.dress.translate(0, -0.26, 0);
  G.coatTail.translate(0, -0.27, 0);
  return G;
}

function mesh(geo, material, parent, x = 0, y = 0, z = 0, sx, sy, sz) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (sx !== undefined) m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// ---------- لوحات النص ----------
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
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
  ctx.fillStyle = admin ? 'rgba(60,0,0,0.6)' : 'rgba(8,12,24,0.55)';
  ctx.fill();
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
  // أيقونات الحالة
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

// ---------- السلاح ----------
function buildWeapon(id) {
  const g = new THREE.Group();
  const gm = geos();
  const black = mat('#1b1d20', 0.4, 0.6), grey = mat('#4b5058', 0.4, 0.5), wood = mat('#6b4428', 0.7);
  if (id === 'rifle') {
    mesh(gm.box, black, g, 0, 0.0, 0.18, 0.05, 0.09, 0.62);
    mesh(gm.box, black, g, 0, 0.01, 0.6, 0.025, 0.025, 0.3);
    mesh(gm.box, wood, g, 0, -0.03, -0.22, 0.05, 0.1, 0.25);
    mesh(gm.box, grey, g, 0, -0.1, 0.22, 0.04, 0.14, 0.06).rotation.x = 0.25;
    mesh(gm.box, black, g, 0, -0.07, 0.0, 0.035, 0.1, 0.04).rotation.x = -0.3;
    mesh(gm.box, grey, g, 0, 0.065, 0.12, 0.03, 0.03, 0.18);
  } else {
    mesh(gm.box, black, g, 0, 0.02, 0.06, 0.035, 0.05, 0.19);
    mesh(gm.box, grey, g, 0, -0.05, -0.0, 0.032, 0.11, 0.05).rotation.x = -0.25;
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
    this.body.traverse(o => { if (o.isMesh && o.material.userData.own) o.material.dispose(); });
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.build();
    if (this.weaponId) { const w = this.weaponId; this.weaponId = null; this.setWeapon(w); }
    if (this.fadedOn) { this.fadedOn = false; this.setFaded(true); }
    if (this.label) this.refreshLabel();
  }

  setLevel(level) { this.level = level; this.refreshLabel(); }
  setFlags(flags) {
    this.flags = Object.assign({}, flags);
    this.refreshLabel();
  }
  refreshLabel() { if (this.label) drawLabel(this.label, this.app.name || '...', this.level, this.app.role, !!this.opts.isSelf, this.flags); }

  setWeapon(id) {
    if (this.weaponId === id) return;
    if (this.weaponMesh && this.weaponMesh.parent) this.weaponMesh.parent.remove(this.weaponMesh);
    this.weaponMesh = null; this.weaponId = id || null;
    if (id && this.parts) {
      this.weaponMesh = buildWeapon(id);
      this.parts.elbowR.add(this.weaponMesh);
      if (this.fadedOn) this.weaponMesh.traverse(o => { if (o.isMesh) o.material = faded(o.material); });
    }
  }

  // الأدمن المخفي بيبان باهت لنفسه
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

  build() {
    const g = geos();
    const a = this.app;
    const female = a.body === 'female';
    const skin = mat(a.skin, 0.6);
    const hairM = mat(a.hairColor, 0.55);
    const C = S.CLOTHES;
    const top = C[a.top] ? a.top : 'tshirt';
    const bottom = C[a.bottom] ? a.bottom : 'jeans';
    const topM = mat(a.topColor, top === 'leather' ? 0.32 : top === 'puffer' || top === 'vest' ? 0.55 : 0.85, top === 'leather' ? 0.15 : 0);
    const topDark = mat(shade(a.topColor, 0.72), 0.8);
    const botM = mat(a.bottomColor, bottom === 'jeans' ? 0.95 : 0.8);
    const shoeM = mat(a.shoesColor, a.shoes === 'formal' ? 0.25 : 0.55, a.shoes === 'formal' ? 0.2 : 0);
    const white = mat('#f4f4f2', 0.8), sole = mat('#f0f0f0', 0.7), darkSole = mat('#2a2522', 0.8);
    const isDress = top === 'dress';
    const sw = female ? 0.95 : 1.12;

    // ---- الحوض والرجلين ----
    const pelvis = new THREE.Group(); pelvis.position.y = 0.92; this.body.add(pelvis);
    mesh(g.pelvis, isDress ? topM : botM, pelvis, 0, 0.02, 0, female ? 1.15 : 1.08, 0.62, 0.74);
    const longPants = !isDress && ['jeans', 'pants', 'joggers', 'cargo'].includes(bottom);
    if (longPants || bottom === 'shorts') mesh(g.belt, mat('#3b2a1e', 0.5), pelvis, 0, 0.09, 0, female ? 1.03 : 1.0, 1, 0.7);
    const legs = [];
    for (const side of [1, -1]) {
      const leg = new THREE.Group(); leg.position.set(0.09 * side, -0.02, 0); pelvis.add(leg);
      mesh(g.thigh, skin, leg, 0, -0.21, 0);
      const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
      mesh(g.shin, skin, knee, 0, -0.2, 0);
      const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
      // البنطلون (طبقة فوق الرجل)
      if (longPants) {
        mesh(g.thighS, botM, leg, 0, -0.21, 0);
        mesh(g.shinS, botM, knee, 0, -0.19, 0);
        if (bottom === 'jeans') mesh(g.cuff, mat(shade(a.bottomColor, 1.25), 0.9), knee, 0, -0.38, 0, 1.3, 1.3, 1.3).rotation.x = Math.PI / 2;
        if (bottom === 'joggers') {
          mesh(g.cuff, botM, knee, 0, -0.39, 0, 1.25, 1.6, 1.25).rotation.x = Math.PI / 2;
          mesh(g.box, white, leg, 0.085 * side, -0.21, 0, 0.012, 0.42, 0.03);
          mesh(g.box, white, knee, 0.072 * side, -0.19, 0, 0.012, 0.36, 0.03);
        }
        if (bottom === 'cargo') mesh(g.box, mat(shade(a.bottomColor, 0.85), 0.9), leg, 0.09 * side, -0.27, 0.01, 0.03, 0.13, 0.11);
      } else if (bottom === 'shorts' && !isDress) {
        mesh(g.shortS, botM, leg, 0, -0.12, 0);
      }
      // الجزمة
      const sh = a.shoes;
      if (sh === 'boots') {
        mesh(g.box, shoeM, foot, 0, 0.0, 0.035, 0.14, 0.11, 0.26);
        mesh(g.box, darkSole, foot, 0, -0.06, 0.035, 0.145, 0.03, 0.27);
        mesh(g.cyl, shoeM, knee, 0, -0.33, 0, 0.078, 0.2, 0.078);
      } else if (sh === 'formal') {
        mesh(g.box, shoeM, foot, 0, -0.01, 0.04, 0.12, 0.08, 0.26);
        mesh(g.box, darkSole, foot, 0, -0.03, -0.07, 0.11, 0.05, 0.05);
      } else if (sh === 'sandals') {
        mesh(g.box, skin, foot, 0, -0.01, 0.04, 0.1, 0.06, 0.22);
        mesh(g.box, darkSole, foot, 0, -0.05, 0.04, 0.12, 0.025, 0.25);
        mesh(g.box, shoeM, foot, 0, 0.0, 0.08, 0.11, 0.02, 0.04);
        mesh(g.box, shoeM, foot, 0, 0.0, -0.02, 0.11, 0.02, 0.04);
      } else {
        mesh(g.box, shoeM, foot, 0, -0.005, 0.04, 0.13, 0.085, 0.26);
        mesh(g.box, sole, foot, 0, -0.05, 0.04, 0.136, 0.03, 0.27);
        mesh(g.box, white, foot, 0, 0.04, 0.08, 0.05, 0.012, 0.1);
      }
      legs.push({ leg, knee });
    }
    if (isDress) mesh(g.dress, ownMat(a.topColor), pelvis, 0, 0.08, 0);
    else if (bottom === 'skirt') mesh(g.skirt, ownMat(a.bottomColor), pelvis, 0, 0.08, 0);

    // ---- الجسم الفوقاني ----
    const spine = new THREE.Group(); spine.position.y = 0.95; this.body.add(spine);
    mesh(g.torso, skin, spine, 0, 0.27, 0, sw, 1, 0.68);
    mesh(g.neck, skin, spine, 0, 0.52, 0);
    const shell = (m, sc = 1) => mesh(g.torsoS, m, spine, 0, 0.27, 0, sw * sc, 1, 0.68 * sc);
    let sleeve = 'none'; // none | short | long
    let sleeveM = topM;
    switch (top) {
      case 'tshirt': shell(topM); sleeve = 'short'; mesh(g.collarRing, topDark, spine, 0, 0.47, 0.0, 1.1, 1.1, 1.1).rotation.x = Math.PI / 2; break;
      case 'tank': shell(topM); mesh(g.box, topM, spine, 0.09, 0.47, 0.06, 0.03, 0.08, 0.02); mesh(g.box, topM, spine, -0.09, 0.47, 0.06, 0.03, 0.08, 0.02); break;
      case 'dress': shell(topM); break;
      case 'shirt': {
        shell(topM); sleeve = 'long';
        for (const s of [1, -1]) { const c = mesh(g.box, topM, spine, 0.04 * s, 0.5, 0.075, 0.07, 0.03, 0.05); c.rotation.z = 0.5 * s; }
        for (let i = 0; i < 4; i++) mesh(g.sphere, white, spine, 0, 0.13 + i * 0.09, 0.122, 0.008);
        mesh(g.box, topDark, spine, 0.07, 0.36, 0.118, 0.05, 0.05, 0.01);
        break;
      }
      case 'hoodie': {
        shell(topM, 1.03); sleeve = 'long';
        mesh(g.hood, topDark, spine, 0, 0.5, -0.07).rotation.x = Math.PI / 2 - 0.5;
        mesh(g.box, topDark, spine, 0, 0.12, 0.12, 0.17, 0.08, 0.02);
        for (const s of [1, -1]) mesh(g.cyl, white, spine, 0.03 * s, 0.38, 0.122, 0.005, 0.12, 0.005);
        break;
      }
      case 'vest': {
        shell(white); sleeve = 'short'; sleeveM = white;
        mesh(g.torsoS, topM, spine, 0, 0.27, 0, sw * 1.1, 1.0, 0.68 * 1.12);
        for (let i = 0; i < 3; i++) mesh(g.ring, topDark, spine, 0, 0.12 + i * 0.13, 0, sw * 1.07, 1, 0.8).rotation.x = Math.PI / 2;
        mesh(g.cyl, topM, spine, 0, 0.5, 0, 0.09, 0.07, 0.08);
        break;
      }
      case 'puffer': {
        mesh(g.torsoS, topM, spine, 0, 0.27, 0, sw * 1.13, 1.02, 0.68 * 1.15); sleeve = 'puffy';
        for (let i = 0; i < 4; i++) mesh(g.ring, topM, spine, 0, 0.08 + i * 0.12, 0, sw * 1.1, 1.2, 0.82).rotation.x = Math.PI / 2;
        mesh(g.cyl, topM, spine, 0, 0.51, 0, 0.095, 0.09, 0.085);
        mesh(g.box, mat('#cccccc', 0.3, 0.8), spine, 0, 0.27, 0.135, 0.008, 0.5, 0.006);
        break;
      }
      case 'jacket': case 'leather': case 'suit': case 'coat': {
        const inner = top === 'suit' ? white : top === 'coat' ? mat('#e7e1d6', 0.8) : mat('#f1efe8', 0.85);
        shell(inner); sleeve = 'long';
        mesh(g.torsoS, topM, spine, 0, 0.27, -0.01, sw * 1.05, 1.01, 0.62);
        for (const s of [1, -1]) {
          mesh(g.box, topM, spine, 0.085 * s * sw, 0.26, 0.112, 0.11 * sw, 0.52, 0.03);
          const lap = mesh(g.box, topDark, spine, 0.055 * s, 0.42, 0.125, 0.04, 0.16, 0.012); lap.rotation.z = -0.35 * s;
        }
        if (top === 'suit') {
          mesh(g.box, mat('#a3171f', 0.5), spine, 0, 0.3, 0.13, 0.035, 0.22, 0.012);
          mesh(g.box, white, spine, -0.1 * sw, 0.38, 0.13, 0.04, 0.025, 0.01);
        }
        if (top === 'leather') mesh(g.box, mat('#c9cdd2', 0.3, 0.9), spine, 0.02, 0.26, 0.13, 0.008, 0.45, 0.006);
        if (top === 'coat') {
          mesh(g.coatTail, ownMat(a.topColor, 0.85), pelvis, 0, 0.12, 0);
          mesh(g.belt, topDark, spine, 0, 0.06, 0, sw * 1.12, 1.4, 0.74);
        }
        break;
      }
      default: shell(topM); sleeve = 'short';
    }

    // ---- الراس ----
    const head = new THREE.Group(); head.position.y = 0.56; spine.add(head);
    mesh(g.head, skin, head, 0, 0.13, 0, 1, 1.08, 1.02);
    mesh(g.ear, skin, head, 0.122, 0.12, 0, 0.5, 1, 0.8);
    mesh(g.ear, skin, head, -0.122, 0.12, 0, 0.5, 1, 0.8);
    mesh(g.nose, skin, head, 0, 0.11, 0.125);
    const eyeW = mat('#ffffff', 0.3), pupilM = mat('#1b1b1b', 0.2);
    this.eyes = [];
    for (const side of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(0.045 * side, 0.145, 0.108); head.add(eg);
      mesh(g.eyeWhite, eyeW, eg, 0, 0, 0, female ? 1.1 : 1, female ? 1.15 : 1, 0.5);
      mesh(g.pupil, pupilM, eg, 0, 0, 0.011);
      const br = mesh(g.brow, mat(shade(a.hairColor, 0.8), 0.8), head, 0.047 * side, 0.188, 0.118);
      br.rotation.z = -0.12 * side;
      this.eyes.push(eg);
    }
    mesh(g.mouth, mat(female ? '#c2455d' : '#7a3b35', 0.5), head, 0, 0.075, 0.12);
    this.buildHair(head, hairM, g, a);
    this.buildHeadwear(head, g, a);

    // ---- الدراعات ----
    const arms = [];
    for (const side of [1, -1]) {
      const arm = new THREE.Group(); arm.position.set((female ? 0.19 : 0.225) * side, 0.44, 0); spine.add(arm);
      mesh(g.upperArm, skin, arm, 0, -0.14, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.29; arm.add(elbow);
      mesh(g.foreArm, skin, elbow, 0, -0.13, 0);
      mesh(g.hand, skin, elbow, 0, -0.27, 0, 0.9, 1.1, 0.75);
      if (sleeve === 'short') mesh(g.shortSleeve, sleeveM, arm, 0, -0.07, 0);
      else if (sleeve === 'long' || sleeve === 'puffy') {
        const k = sleeve === 'puffy' ? 1.25 : 1;
        mesh(g.upperS, sleeveM, arm, 0, -0.14, 0, k, 1, k);
        mesh(g.foreS, sleeveM, elbow, 0, -0.12, 0, k, 1, k);
        mesh(g.cuff, sleeve === 'puffy' ? topM : topDark, elbow, 0, -0.21, 0, 1.05 * k, 1.05 * k, 1.4).rotation.x = Math.PI / 2;
      }
      if (side === 1 && a.extra === 'watch') mesh(g.cyl, mat(a.extraColor, 0.3, 0.7), elbow, 0, -0.2, 0, 0.052, 0.035, 0.052);
      arms.push({ arm, elbow });
    }
    this.buildExtra(spine, g, a);

    this.parts = { pelvis, spine, head, legL: legs[0].leg, kneeL: legs[0].knee, legR: legs[1].leg, kneeR: legs[1].knee, armL: arms[0].arm, elbowL: arms[0].elbow, armR: arms[1].arm, elbowR: arms[1].elbow };
  }

  buildHair(head, hairM, g, a) {
    const hg = new THREE.Group(); hg.position.y = 0.13; head.add(hg);
    const cap = () => { const c = mesh(g.hairCap, hairM, hg, 0, 0.012, -0.006, 1.04, 1.04, 1.07); c.rotation.x = -0.28; return c; };
    const hatOn = a.hat && a.hat !== 'nohat';
    let style = a.hair;
    if (hatOn && ['afro', 'spiky', 'mohawk', 'bun'].includes(style)) style = 'short';
    switch (style) {
      case 'short': cap(); break;
      case 'long': cap(); mesh(g.hairLong, hairM, hg, 0, -0.1, -0.075, 1.08, 1, 0.55); break;
      case 'ponytail': cap(); mesh(g.bun, hairM, hg, 0, 0.02, -0.14, 0.6); mesh(g.tail, hairM, hg, 0, -0.1, -0.17).rotation.x = 0.25; break;
      case 'spiky': {
        cap();
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2, tilt = 0.55;
          const s = mesh(g.spike, hairM, hg);
          const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(tilt), Math.cos(tilt), Math.cos(ang) * Math.sin(tilt) - 0.25).normalize();
          s.position.copy(dir.clone().multiplyScalar(0.13));
          s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        }
        mesh(g.spike, hairM, hg, 0, 0.15, 0, 1.2, 1.3, 1.2);
        break;
      }
      case 'afro': mesh(g.hairAfro, hairM, hg, 0, 0.04, -0.025, 1, 0.92, 1); break;
      case 'bun': cap(); mesh(g.bun, hairM, hg, 0, 0.14, -0.07); break;
      case 'mohawk':
        for (let i = 0; i < 6; i++) {
          const ang = -0.5 + i * 0.42;
          const s = mesh(g.spike, hairM, hg, 0, Math.cos(ang) * 0.13, Math.sin(-ang) * 0.13, 0.6, 1.3, 1.2);
          s.rotation.x = -ang;
        }
        break;
      default: break;
    }
  }

  buildHeadwear(head, g, a) {
    const black = mat('#141414', 0.3, 0.4);
    const hc = a.hatColor || '#222222';
    switch (a.hat) {
      case 'cap': { const m = mat(hc, 0.7); mesh(g.capTop, m, head, 0, 0.15, -0.005).rotation.x = -0.15; mesh(g.capBrim, m, head, 0, 0.2, 0.08).rotation.x = 0.12; break; }
      case 'beanie': { const m = mat(hc, 0.95); mesh(g.capTop, m, head, 0, 0.14, -0.01, 1.02, 1.25, 1.05).rotation.x = -0.2; mesh(g.ring, m, head, 0, 0.17, 0, 0.82, 0.82, 0.9).rotation.x = Math.PI / 2 - 0.2; break; }
      case 'cowboy': { const m = mat(hc, 0.85); mesh(g.cyl, m, head, 0, 0.24, -0.01, 0.25, 0.015, 0.25); mesh(g.cyl, m, head, 0, 0.31, -0.01, 0.12, 0.13, 0.13); mesh(g.belt, mat('#3b2a1e', 0.6), head, 0, 0.26, -0.01, 0.78, 1, 0.8); break; }
      case 'tophat': { const m = mat(hc, 0.5); mesh(g.cyl, m, head, 0, 0.24, -0.01, 0.2, 0.015, 0.2); mesh(g.cyl, m, head, 0, 0.36, -0.01, 0.12, 0.24, 0.12); mesh(g.belt, mat('#a3171f', 0.5), head, 0, 0.27, -0.01, 0.76, 1.2, 0.76); break; }
      case 'crown': {
        const gold = mat('#ffcc33', 0.25, 0.9);
        mesh(g.cyl, gold, head, 0, 0.27, -0.01, 0.13, 0.06, 0.13);
        for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2; mesh(g.cone, gold, head, Math.sin(an) * 0.12, 0.33, Math.cos(an) * 0.12 - 0.01, 0.025, 0.09, 0.025); }
        mesh(g.sphere, mat('#e0115f', 0.2, 0.3), head, 0, 0.27, 0.125, 0.02);
        break;
      }
      default: break;
    }
    if (a.glasses === 'glasses') {
      for (const s of [1, -1]) mesh(g.lens, black, head, 0.045 * s, 0.145, 0.124);
      mesh(g.box, black, head, 0, 0.148, 0.126, 0.03, 0.006, 0.006);
    } else if (a.glasses === 'sunglasses') {
      for (const s of [1, -1]) mesh(g.box, mat('#0b0b0b', 0.1, 0.6), head, 0.045 * s, 0.145, 0.126, 0.055, 0.032, 0.01);
      mesh(g.box, black, head, 0, 0.152, 0.127, 0.03, 0.006, 0.006);
    }
    if (a.extra === 'headphones') {
      mesh(g.band, mat('#222222', 0.4, 0.3), head, 0, 0.13, 0);
      for (const s of [1, -1]) mesh(g.cyl, mat(a.extraColor, 0.4), head, 0.14 * s, 0.12, 0, 0.048, 0.04, 0.048).rotation.z = Math.PI / 2;
    }
  }

  buildExtra(spine, g, a) {
    const c = mat(a.extraColor || '#795548', 0.8);
    switch (a.extra) {
      case 'backpack':
        mesh(g.box, c, spine, 0, 0.3, -0.17, 0.26, 0.34, 0.13);
        mesh(g.box, mat(shade(a.extraColor || '#795548', 0.7), 0.8), spine, 0, 0.2, -0.24, 0.2, 0.12, 0.04);
        for (const s of [1, -1]) mesh(g.box, c, spine, 0.09 * s, 0.33, 0.1, 0.03, 0.3, 0.02);
        break;
      case 'scarf':
        mesh(g.collarRing, c, spine, 0, 0.5, 0, 1.6, 1.6, 2.2).rotation.x = Math.PI / 2;
        mesh(g.box, c, spine, 0.06, 0.35, 0.12, 0.06, 0.22, 0.02);
        break;
      case 'chain': { const gold = mat('#ffcc33', 0.2, 0.95); const ch = mesh(g.chain, gold, spine, 0, 0.42, 0.06, 1, 1.3, 1); ch.rotation.x = 1.25; mesh(g.sphere, gold, spine, 0, 0.32, 0.125, 0.022); break; }
      default: break;
    }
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
    const t = this.time;
    const P = {
      legL: 0, legR: 0, legLz: 0, legRz: 0, kneeL: 0, kneeR: 0, armLx: 0, armRx: 0, armLz: 0.09, armRz: -0.09,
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
      case 'jump':
        P.legL = -0.6; P.legR = -0.15; P.kneeL = 1.1; P.kneeR = 0.6;
        P.armLz = 0.9; P.armRz = -0.9; P.armLx = -0.3; P.armRx = -0.3; P.spineX = 0.1;
        break;
      case 'swim': {
        this.phase += dt * 5; const ph = this.phase;
        P.bodyX = 1.2;
        P.armLx = -Math.PI + Math.sin(ph); P.armRx = -Math.PI - Math.sin(ph);
        P.armLz = 0.4; P.armRz = -0.4;
        P.legL = Math.sin(ph * 2) * 0.35; P.legR = -Math.sin(ph * 2) * 0.35; P.headX = -0.9;
        break;
      }
      case 'drive':
        P.bodyY = -0.47; P.legL = P.legR = -1.45; P.kneeL = P.kneeR = 1.35;
        P.armLx = P.armRx = -1.05; P.armLz = -0.15; P.armRz = 0.15; P.elbowL = P.elbowR = -0.55;
        break;
      case 'ride':
        P.bodyY = -0.36; P.legL = P.legR = -1.05; P.legLz = 0.32; P.legRz = -0.32; P.kneeL = P.kneeR = 1.55;
        P.armLx = P.armRx = -1.2; P.armLz = 0.2; P.armRz = -0.2; P.elbowL = P.elbowR = -0.35; P.spineX = 0.32;
        break;
      case 'down':
        P.bodyX = -Math.PI / 2; P.bodyY = -0.86; P.armLz = 1.2; P.armRz = -1.0; P.legLz = 0.15; P.legRz = -0.15; P.headY = 0.4;
        break;
      case 'eat':
        P.armRx = -0.9; P.elbowR = -2.1 + Math.sin(t * 5) * 0.25; P.armRz = 0.25; P.headX = 0.08;
        break;
      case 'handsup':
        P.armLz = 2.75; P.armRz = -2.75; P.elbowL = P.elbowR = -0.35; P.headX = 0.05;
        break;
      case 'cuffed':
        P.armLx = P.armRx = 0.45; P.armLz = -0.15; P.armRz = 0.15; P.elbowL = P.elbowR = -0.7; P.headX = 0.15;
        break;
      case 'wave': P.armRz = -2.55 + Math.sin(t * 9) * 0.3; P.elbowR = -0.25; P.headY = -0.15; break;
      case 'dance': {
        const b = Math.sin(t * 7);
        P.bodyY = Math.abs(b) * 0.09; P.spineY = Math.sin(t * 3.5) * 0.45;
        P.armLz = 1.9 + Math.sin(t * 7) * 0.6; P.armRz = -1.9 + Math.sin(t * 7) * 0.6; P.elbowL = P.elbowR = -0.9;
        P.legL = Math.max(0, b) * -0.5; P.legR = Math.max(0, -b) * -0.5;
        P.kneeL = Math.max(0, b) * 0.9; P.kneeR = Math.max(0, -b) * 0.9; P.headX = Math.sin(t * 7) * 0.12;
        break;
      }
      case 'sit':
        P.bodyY = -0.77; P.legL = P.legR = -1.45; P.kneeL = 0.3; P.kneeR = 0.45;
        P.armLx = P.armRx = -0.6; P.elbowL = P.elbowR = -0.3; P.spineX = -0.08;
        break;
      case 'clap': { const c = Math.sin(t * 13); P.armLx = P.armRx = -1.25; P.armLz = -0.15 - c * 0.18; P.armRz = 0.15 + c * 0.18; P.elbowL = P.elbowR = -0.75; break; }
      case 'cheer': { const b = Math.abs(Math.sin(t * 6)); P.armLz = 2.7 + b * 0.2; P.armRz = -2.7 - b * 0.2; P.bodyY = b * 0.12; P.kneeL = P.kneeR = (1 - b) * 0.4; P.legL = P.legR = -(1 - b) * 0.2; break; }
      case 'think':
        P.armRx = -0.55; P.elbowR = -2.3; P.armRz = 0.25; P.armLx = -0.5; P.elbowL = -1.5; P.armLz = -0.35;
        P.headX = 0.12; P.headY = Math.sin(t * 0.8) * 0.2;
        break;
      default:
        P.armLz = 0.09 + Math.sin(t * 1.3) * 0.02; P.armRz = -0.09 - Math.sin(t * 1.3) * 0.02;
        P.spineX = breathe * 0.5; P.headY = Math.sin(t * 0.5) * 0.12;
    }
    // ماسك سلاح: الدراع اليمين لقدام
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

    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 0.1 : 1;
    if (this.blinkT < 0) this.blinkT = 2.5 + Math.random() * 3.5;
    for (const e of this.eyes) e.scale.y = blink;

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
