// بناء الشخصية 3D (جسم، شعر، لبس، إكسسوارات) + الأنيميشن + اسم الشخصية فوق راسها
import * as THREE from 'three';

const S = window.SHARED;
const matCache = new Map();
function mat(color, rough = 0.75, metal = 0) {
  const key = color + '|' + rough + '|' + metal;
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); matCache.set(key, m); }
  return m;
}
function ownMat(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
  m.userData.own = true;
  return m;
}
function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
}

let G = null; // geometries مشتركة
function geos() {
  if (G) return G;
  G = {
    thigh: new THREE.CapsuleGeometry(0.075, 0.28, 6, 12),
    shin: new THREE.CapsuleGeometry(0.062, 0.3, 6, 12),
    shoe: new THREE.BoxGeometry(0.13, 0.09, 0.25),
    pelvis: new THREE.SphereGeometry(0.15, 20, 14),
    torso: new THREE.CapsuleGeometry(0.16, 0.26, 8, 18),
    neck: new THREE.CylinderGeometry(0.052, 0.058, 0.12, 12),
    head: new THREE.SphereGeometry(0.125, 28, 20),
    upperArm: new THREE.CapsuleGeometry(0.05, 0.19, 6, 10),
    foreArm: new THREE.CapsuleGeometry(0.045, 0.18, 6, 10),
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
    hood: new THREE.TorusGeometry(0.12, 0.045, 10, 20),
    stripe: new THREE.BoxGeometry(0.1, 0.3, 0.02),
    tie: new THREE.BoxGeometry(0.035, 0.22, 0.015),
    pocket: new THREE.BoxGeometry(0.17, 0.08, 0.02),
    belt: new THREE.CylinderGeometry(0.162, 0.162, 0.035, 20, 1, true),
    lens: new THREE.TorusGeometry(0.028, 0.006, 8, 18),
    shade: new THREE.BoxGeometry(0.055, 0.032, 0.01),
    bridge: new THREE.BoxGeometry(0.03, 0.006, 0.006),
    capTop: new THREE.SphereGeometry(0.145, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    capBrim: new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI),
    hatBrim: new THREE.CylinderGeometry(0.23, 0.23, 0.014, 28),
    hatCrown: new THREE.CylinderGeometry(0.115, 0.13, 0.13, 24),
    band: new THREE.TorusGeometry(0.148, 0.014, 8, 24, Math.PI),
    cup: new THREE.CylinderGeometry(0.048, 0.048, 0.04, 16),
  };
  G.skirt.translate(0, -0.16, 0);
  G.dress.translate(0, -0.26, 0);
  return G;
}

function mesh(geo, material, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ---------- لوحات النص (اسم الشخصية وفقاعة الشات) ----------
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
  canvas.width = 512; canvas.height = 140;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.75, 1.75 * 140 / 512, 1);
  sp.renderOrder = 10;
  return { sprite: sp, canvas, tex };
}

function drawLabel(lbl, name, level, role, isSelf) {
  const { canvas, tex } = lbl;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.font = `bold 46px ${FONT}`;
  const roleLabel = (S.OPTIONS.role.find(r => r.id === role) || {}).label || '';
  const w = Math.min(500, Math.max(ctx.measureText(name).width + 60, 220));
  roundRect(ctx, (512 - w) / 2, 8, w, 124, 30);
  ctx.fillStyle = 'rgba(8,12,24,0.55)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = isSelf ? 'rgba(120,220,255,0.9)' : 'rgba(255,255,255,0.25)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 6;
  ctx.fillText(name, 256, 60);
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillStyle = ROLE_COLORS[role] || '#9be7ff';
  ctx.fillText(roleLabel, 256, 108);
  // دايرة الليفل
  ctx.fillStyle = '#ffd34d';
  ctx.font = `bold 28px ${FONT}`;
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillText('Lv' + level, (512 - w) / 2 + 18, 108);
  ctx.textAlign = 'center';
  ctx.shadowBlur = 0;
  tex.needsUpdate = true;
}

function wrapLines(ctx, text, maxW, maxLines) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    if (lines.length >= maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] += '…';
  return lines;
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
    this.setAppearance(appearance || S.DEFAULT_CHARACTER);
    if (opts.label !== false) {
      this.label = makeLabelSprite();
      this.label.sprite.position.y = 2.12;
      this.root.add(this.label.sprite);
    }
    this.bubble = null;
    this.bubbleT = 0;
  }

  setAppearance(app) {
    this.app = Object.assign({}, S.DEFAULT_CHARACTER, app);
    // نمسح الجسم القديم ونبني من جديد
    this.body.traverse(o => { if (o.isMesh && o.material.userData.own) o.material.dispose(); });
    while (this.body.children.length) this.body.remove(this.body.children[0]);
    this.build();
    if (this.label) this.refreshLabel();
  }

  setLevel(level) { this.level = level; this.refreshLabel(); }
  refreshLabel() { if (this.label) drawLabel(this.label, this.app.name || '...', this.level, this.app.role, !!this.opts.isSelf); }

  build() {
    const g = geos();
    const a = this.app;
    const female = a.body === 'female';
    const skin = mat(a.skin, 0.6);
    const top = mat(a.topColor, 0.8);
    const topDark = mat(shade(a.topColor, 0.75), 0.8);
    const bottomM = mat(a.bottomColor, a.bottom === 'jeans' ? 0.95 : 0.8);
    const shoes = mat(a.shoesColor, 0.5);
    const hairM = mat(a.hairColor, 0.55);
    const isDress = a.top === 'dress';

    // ---- الحوض والرجلين ----
    const pelvis = new THREE.Group();
    pelvis.position.y = 0.92;
    this.body.add(pelvis);
    const pm = mesh(g.pelvis, isDress ? top : bottomM, pelvis, 0, 0.02, 0);
    pm.scale.set(female ? 1.12 : 1.05, 0.6, 0.72);
    if (!isDress && (a.bottom === 'pants' || a.bottom === 'jeans')) {
      mesh(g.belt, mat('#3b2a1e', 0.6), pelvis, 0, 0.09, 0).scale.set(female ? 1.0 : 0.98, 1, 0.68);
    }
    const thighColor = isDress || a.bottom === 'skirt' ? skin : bottomM;
    const shinColor = (!isDress && (a.bottom === 'pants' || a.bottom === 'jeans')) ? bottomM : skin;
    const legs = [];
    for (const side of [1, -1]) {
      const leg = new THREE.Group();
      leg.position.set(0.09 * side, -0.02, 0);
      pelvis.add(leg);
      mesh(g.thigh, thighColor, leg, 0, -0.21, 0);
      const knee = new THREE.Group(); knee.position.y = -0.43; leg.add(knee);
      mesh(g.shin, shinColor, knee, 0, -0.2, 0);
      const foot = new THREE.Group(); foot.position.y = -0.43; knee.add(foot);
      mesh(g.shoe, shoes, foot, 0, -0.01, 0.04);
      legs.push({ leg, knee });
    }
    if (isDress) mesh(g.dress, ownMat(a.topColor), pelvis, 0, 0.08, 0);
    else if (a.bottom === 'skirt') mesh(g.skirt, ownMat(a.bottomColor), pelvis, 0, 0.08, 0);

    // ---- الجسم الفوقاني ----
    const spine = new THREE.Group();
    spine.position.y = 0.95;
    this.body.add(spine);
    const torso = mesh(g.torso, top, spine, 0, 0.27, 0);
    torso.scale.set(female ? 0.95 : 1.12, 1, 0.68);
    mesh(g.neck, skin, spine, 0, 0.52, 0);
    if (a.top === 'hoodie') {
      const hood = mesh(g.hood, topDark, spine, 0, 0.5, -0.07); hood.rotation.x = Math.PI / 2 - 0.5;
      mesh(g.pocket, topDark, spine, 0, 0.12, 0.112);
    } else if (a.top === 'jacket') {
      mesh(g.stripe, mat('#f4f1ea', 0.8), spine, 0, 0.27, 0.11);
    } else if (a.top === 'suit') {
      mesh(g.stripe, mat('#ffffff', 0.7), spine, 0, 0.29, 0.108).scale.set(0.8, 1, 1);
      mesh(g.tie, mat('#a3171f', 0.5), spine, 0, 0.3, 0.12);
    }

    // ---- الراس ----
    const head = new THREE.Group(); head.position.y = 0.56; spine.add(head);
    const hm = mesh(g.head, skin, head, 0, 0.13, 0); hm.scale.set(1, 1.08, 1.02);
    mesh(g.ear, skin, head, 0.122, 0.12, 0).scale.set(0.5, 1, 0.8);
    mesh(g.ear, skin, head, -0.122, 0.12, 0).scale.set(0.5, 1, 0.8);
    mesh(g.nose, skin, head, 0, 0.11, 0.125);
    const eyeW = mat('#ffffff', 0.3), pupilM = mat('#1b1b1b', 0.2);
    this.eyes = [];
    for (const side of [1, -1]) {
      const eg = new THREE.Group(); eg.position.set(0.045 * side, 0.145, 0.108); head.add(eg);
      const ew = mesh(g.eyeWhite, eyeW, eg); ew.scale.set(female ? 1.1 : 1, female ? 1.15 : 1, 0.5);
      mesh(g.pupil, pupilM, eg, 0, 0, 0.011);
      const br = mesh(g.brow, mat(shade(a.hairColor, 0.8), 0.8), head, 0.047 * side, 0.188, 0.118);
      br.rotation.z = -0.12 * side;
      this.eyes.push(eg);
    }
    mesh(g.mouth, mat(female ? '#c2455d' : '#7a3b35', 0.5), head, 0, 0.075, 0.12);
    this.buildHair(head, hairM, g, a);
    this.buildAccessory(head, g, a);

    // ---- الدراعات ----
    const arms = [];
    const sleeveUpper = (a.top === 'tank' || isDress) ? skin : top;
    const sleeveFore = (a.top === 'hoodie' || a.top === 'jacket' || a.top === 'suit') ? top : skin;
    for (const side of [1, -1]) {
      const arm = new THREE.Group();
      arm.position.set((female ? 0.19 : 0.225) * side, 0.44, 0);
      spine.add(arm);
      mesh(g.upperArm, sleeveUpper, arm, 0, -0.14, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.29; arm.add(elbow);
      mesh(g.foreArm, sleeveFore, elbow, 0, -0.13, 0);
      mesh(g.hand, skin, elbow, 0, -0.27, 0).scale.set(0.9, 1.1, 0.75);
      arms.push({ arm, elbow });
    }

    this.parts = { pelvis, spine, head, legL: legs[0].leg, kneeL: legs[0].knee, legR: legs[1].leg, kneeR: legs[1].knee, armL: arms[0].arm, elbowL: arms[0].elbow, armR: arms[1].arm, elbowR: arms[1].elbow };
  }

  buildHair(head, hairM, g, a) {
    const hg = new THREE.Group(); hg.position.y = 0.13; head.add(hg);
    const cap = () => { const c = mesh(g.hairCap, hairM, hg, 0, 0.012, -0.006); c.rotation.x = -0.28; c.scale.set(1.04, 1.04, 1.07); return c; };
    switch (a.hair) {
      case 'short': cap(); break;
      case 'long': {
        cap();
        const b = mesh(g.hairLong, hairM, hg, 0, -0.1, -0.075); b.scale.set(1.08, 1, 0.55);
        break;
      }
      case 'ponytail': {
        cap();
        mesh(g.bun, hairM, hg, 0, 0.02, -0.14).scale.setScalar(0.6);
        const t = mesh(g.tail, hairM, hg, 0, -0.1, -0.17); t.rotation.x = 0.25;
        break;
      }
      case 'spiky': {
        cap();
        const n = 9;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          const tilt = 0.55;
          const s = mesh(g.spike, hairM, hg);
          const dir = new THREE.Vector3(Math.sin(ang) * Math.sin(tilt), Math.cos(tilt), Math.cos(ang) * Math.sin(tilt) - 0.25).normalize();
          s.position.copy(dir.clone().multiplyScalar(0.13));
          s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        }
        mesh(g.spike, hairM, hg, 0, 0.15, 0).scale.set(1.2, 1.3, 1.2);
        break;
      }
      case 'afro': mesh(g.hairAfro, hairM, hg, 0, 0.04, -0.025).scale.set(1, 0.92, 1); break;
      case 'bun': cap(); mesh(g.bun, hairM, hg, 0, 0.14, -0.07); break;
      case 'mohawk': {
        for (let i = 0; i < 6; i++) {
          const ang = -0.5 + i * 0.42;
          const s = mesh(g.spike, hairM, hg, 0, Math.cos(ang) * 0.13, Math.sin(-ang) * 0.13 + 0.0);
          s.rotation.x = -ang;
          s.scale.set(0.6, 1.3, 1.2);
        }
        break;
      }
      default: break; // أصلع
    }
  }

  buildAccessory(head, g, a) {
    const black = mat('#141414', 0.3, 0.4);
    switch (a.accessory) {
      case 'glasses':
        for (const s of [1, -1]) mesh(g.lens, black, head, 0.045 * s, 0.145, 0.124);
        mesh(g.bridge, black, head, 0, 0.148, 0.126);
        break;
      case 'sunglasses':
        for (const s of [1, -1]) mesh(g.shade, mat('#0b0b0b', 0.1, 0.6), head, 0.045 * s, 0.145, 0.126);
        mesh(g.bridge, black, head, 0, 0.152, 0.127);
        break;
      case 'cap': {
        const cm = mat(a.topColor, 0.7);
        const c = mesh(g.capTop, cm, head, 0, 0.15, -0.005); c.rotation.x = -0.15;
        mesh(g.capBrim, cm, head, 0, 0.2, 0.08).rotation.x = 0.12;
        break;
      }
      case 'hat': {
        const hm = mat('#3e2c1f', 0.8);
        mesh(g.hatBrim, hm, head, 0, 0.235, -0.01);
        mesh(g.hatCrown, hm, head, 0, 0.3, -0.01);
        mesh(g.belt, mat('#1a1a1a', 0.6), head, 0, 0.255, -0.01).scale.set(0.75, 1, 0.75);
        break;
      }
      case 'headphones': {
        const hp = mat('#222', 0.4, 0.3);
        mesh(g.band, hp, head, 0, 0.13, 0);
        for (const s of [1, -1]) { const c = mesh(g.cup, mat('#e84393', 0.4), head, 0.14 * s, 0.12, 0); c.rotation.z = Math.PI / 2; }
        break;
      }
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
      sp.position.y = 2.62;
      sp.renderOrder = 11;
      this.root.add(sp);
      this.bubble = { sprite: sp, canvas, tex };
    }
    const { canvas, tex, sprite } = this.bubble;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 170);
    ctx.font = `${kind === 'action' ? 'italic ' : ''}bold 34px ${FONT}`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    const lines = wrapLines(ctx, kind === 'action' ? `* ${text} *` : text, 450, 3);
    const lh = 40;
    const h = lines.length * lh + 30;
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
      legL: 0, legR: 0, kneeL: 0, kneeR: 0, armLx: 0, armRx: 0, armLz: 0.09, armRz: -0.09,
      elbowL: -0.12, elbowR: -0.12, spineX: 0, spineY: 0, headX: 0, headY: 0, bodyY: 0, bodyX: 0,
    };
    const breathe = Math.sin(t * 2) * 0.02;
    switch (anim) {
      case 'walk':
      case 'run': {
        const run = anim === 'run';
        this.phase += dt * (run ? 11 : 7.5) * Math.max(0.5, Math.min(1.3, speed / (run ? 9 : 5)));
        const ph = this.phase, A = run ? 0.95 : 0.6;
        P.legL = Math.sin(ph) * A; P.legR = -Math.sin(ph) * A;
        P.kneeL = Math.max(0, -Math.cos(ph)) * A * 1.4 + 0.1;
        P.kneeR = Math.max(0, Math.cos(ph)) * A * 1.4 + 0.1;
        P.armLx = -Math.sin(ph) * A * 0.85; P.armRx = Math.sin(ph) * A * 0.85;
        P.elbowL = P.elbowR = run ? -1.2 : -0.35;
        P.bodyY = Math.abs(Math.sin(ph)) * (run ? 0.07 : 0.035);
        P.spineX = run ? 0.22 : 0.05;
        P.spineY = Math.sin(ph) * 0.08;
        break;
      }
      case 'jump':
        P.legL = -0.6; P.legR = -0.15; P.kneeL = 1.1; P.kneeR = 0.6;
        P.armLz = 0.9; P.armRz = -0.9; P.armLx = -0.3; P.armRx = -0.3; P.spineX = 0.1;
        break;
      case 'swim': {
        this.phase += dt * 5;
        const ph = this.phase;
        P.bodyX = 1.2; P.bodyY = 0;
        P.armLx = -Math.PI + Math.sin(ph) * 1.0; P.armRx = -Math.PI - Math.sin(ph) * 1.0;
        P.armLz = 0.4; P.armRz = -0.4;
        P.legL = Math.sin(ph * 2) * 0.35; P.legR = -Math.sin(ph * 2) * 0.35;
        P.headX = -0.9;
        break;
      }
      case 'wave':
        P.armRz = -2.55 + Math.sin(t * 9) * 0.3; P.elbowR = -0.25; P.headY = -0.15;
        break;
      case 'dance': {
        const b = Math.sin(t * 7);
        P.bodyY = Math.abs(b) * 0.09; P.spineY = Math.sin(t * 3.5) * 0.45;
        P.armLz = 1.9 + Math.sin(t * 7) * 0.6; P.armRz = -1.9 + Math.sin(t * 7) * 0.6;
        P.elbowL = P.elbowR = -0.9;
        P.legL = Math.max(0, b) * -0.5; P.legR = Math.max(0, -b) * -0.5;
        P.kneeL = Math.max(0, b) * 0.9; P.kneeR = Math.max(0, -b) * 0.9;
        P.headX = Math.sin(t * 7) * 0.12;
        break;
      }
      case 'sit':
        P.bodyY = -0.77; P.legL = P.legR = -1.45; P.kneeL = 0.3; P.kneeR = 0.45;
        P.armLx = P.armRx = -0.6; P.elbowL = P.elbowR = -0.3; P.spineX = -0.08;
        break;
      case 'clap': {
        const c = Math.sin(t * 13);
        P.armLx = P.armRx = -1.25; P.armLz = -0.15 - c * 0.18; P.armRz = 0.15 + c * 0.18;
        P.elbowL = P.elbowR = -0.75;
        break;
      }
      case 'cheer': {
        const b = Math.abs(Math.sin(t * 6));
        P.armLz = 2.7 + b * 0.2; P.armRz = -2.7 - b * 0.2; P.bodyY = b * 0.12;
        P.kneeL = P.kneeR = (1 - b) * 0.4; P.legL = P.legR = -(1 - b) * 0.2;
        break;
      }
      case 'think':
        P.armRx = -0.55; P.elbowR = -2.3; P.armRz = 0.25; P.armLx = -0.5; P.elbowL = -1.5; P.armLz = -0.35;
        P.headX = 0.12; P.headY = Math.sin(t * 0.8) * 0.2;
        break;
      default: // idle
        P.armLz = 0.09 + Math.sin(t * 1.3) * 0.02; P.armRz = -0.09 - Math.sin(t * 1.3) * 0.02;
        P.spineX = breathe * 0.5; P.headY = Math.sin(t * 0.5) * 0.12;
    }

    const k = 1 - Math.exp(-dt * 14);
    const cur = this.pose;
    for (const key in P) cur[key] = cur[key] === undefined ? P[key] : cur[key] + (P[key] - cur[key]) * k;
    const p = this.parts;
    p.legL.rotation.x = cur.legL; p.legR.rotation.x = cur.legR;
    p.kneeL.rotation.x = cur.kneeL; p.kneeR.rotation.x = cur.kneeR;
    p.armL.rotation.x = cur.armLx; p.armR.rotation.x = cur.armRx;
    p.armL.rotation.z = cur.armLz; p.armR.rotation.z = cur.armRz;
    p.elbowL.rotation.x = cur.elbowL; p.elbowR.rotation.x = cur.elbowR;
    p.spine.rotation.x = cur.spineX; p.spine.rotation.y = cur.spineY;
    p.head.rotation.x = cur.headX; p.head.rotation.y = cur.headY;
    // الدوران حوالين الوسط (ارتفاع 1 متر) مش حوالين الرجل
    this.body.rotation.x = cur.bodyX;
    this.body.position.y = cur.bodyY + (1 - Math.cos(cur.bodyX));
    this.body.position.z = -Math.sin(cur.bodyX);
    p.spine.scale.y = 1 + breathe * 0.3;

    // رمش العين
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

  setLabelVisible(v) {
    if (this.label) this.label.sprite.visible = v;
  }

  dispose() {
    if (this.label) { this.label.tex.dispose(); this.label.sprite.material.dispose(); }
    if (this.bubble) { this.bubble.tex.dispose(); this.bubble.sprite.material.dispose(); }
    this.root.traverse(o => { if (o.isMesh && o.material && o.material.userData.own) o.material.dispose(); });
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
