// العربيات والموتوسيكلات: موديلات 3D واقعية (جسم منحني، إزاز عاكس، بويه لامعة، عجل بجنوط) + فيزيا السواقة
// لو فيه موديلات حقيقية في assets/manifest.json بتتستخدم بدل المبنية بالكود
import * as THREE from 'three';
import { cloneCar } from './graphics.js';

const S = window.SHARED;

// ---------- خامات ----------
const mcache = new Map();
function paintMat(color) {
  const key = 'paint' + color;
  let m = mcache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
    m.userData.paint = true;
    mcache.set(key, m);
  }
  return m;
}
function M(key, make) { let m = mcache.get(key); if (!m) { m = make(); mcache.set(key, m); } return m; }
const MAT = {
  glass: () => M('glass', () => new THREE.MeshPhysicalMaterial({ color: '#0b1218', metalness: 0.9, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.88 })),
  chrome: () => M('chrome', () => new THREE.MeshStandardMaterial({ color: '#e8eef2', metalness: 1, roughness: 0.12 })),
  rubber: () => M('rubber', () => new THREE.MeshStandardMaterial({ color: '#121212', roughness: 0.92 })),
  plastic: () => M('plastic', () => new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.65 })),
  rim: () => M('rim', () => new THREE.MeshStandardMaterial({ color: '#b9c0c6', metalness: 0.95, roughness: 0.25 })),
  disc: () => M('disc', () => new THREE.MeshStandardMaterial({ color: '#5a5d61', metalness: 0.8, roughness: 0.45 })),
  head: () => M('head', () => new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff4d6', emissiveIntensity: 1.6, roughness: 0.1, metalness: 0.3 })),
  tail: () => M('tail', () => new THREE.MeshStandardMaterial({ color: '#b0000f', emissive: '#ff1020', emissiveIntensity: 1.3, roughness: 0.2 })),
  amber: () => M('amber', () => new THREE.MeshStandardMaterial({ color: '#ff8c1a', emissive: '#ff7a00', emissiveIntensity: 0.6, roughness: 0.25 })),
  interior: () => M('interior', () => new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.9 })),
  plate: () => M('plate', () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 32;
    const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 128, 32); x.strokeStyle = '#1a3a8a'; x.lineWidth = 3; x.strokeRect(2, 2, 124, 28);
    x.fillStyle = '#111'; x.font = 'bold 20px Arial'; x.textAlign = 'center'; x.fillText('DNY ' + (100 + Math.floor(Math.random() * 900)), 64, 23);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
  }),
};

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20);

function add(parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}

// جسم مفرّغ من بروفايل جانبي (z = الطول، y = الارتفاع) وبيتمد بعرض W بحواف ناعمة
const profileCache = new Map();
function extrudeProfile(key, points, width, bevel = 0.07) {
  const k = key + width;
  if (profileCache.has(k)) return profileCache.get(k);
  const shape = new THREE.Shape();
  points.forEach((p, i) => {
    if (p.arc) shape.absarc(p.arc[0], p.arc[1], p.arc[2], p.arc[3], p.arc[4], !!p.arc[5]);
    else if (p.q) shape.quadraticCurveTo(p.q[0], p.q[1], p.q[2], p.q[3]);
    else if (i === 0) shape.moveTo(p[0], p[1]);
    else shape.lineTo(p[0], p[1]);
  });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 10 });
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2 - bevel, 0, 0);
  geo.computeVertexNormals();
  profileCache.set(k, geo);
  return geo;
}

// العجلة: كاوتش منحني + جنط بأصابع + ديسك فرامل
const wheelCache = new Map();
function wheelGeos(r, w) {
  const k = r + '|' + w;
  if (wheelCache.has(k)) return wheelCache.get(k);
  const pts = [];
  const rr = r * 0.66;
  pts.push(new THREE.Vector2(rr, -w / 2));
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; pts.push(new THREE.Vector2(r - w * 0.18 + Math.cos(a) * w * 0.18, Math.sin(a) * w / 2)); }
  pts.push(new THREE.Vector2(rr, w / 2));
  const tire = new THREE.LatheGeometry(pts, 28); tire.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(rr, rr, w * 0.7, 24); rim.rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(w * 0.2, rr * 0.95, rr * 0.18); spoke.translate(0, rr * 0.48, 0);
  const hub = new THREE.CylinderGeometry(rr * 0.22, rr * 0.22, w * 0.8, 12); hub.rotateZ(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(rr * 0.8, rr * 0.8, 0.03, 20); disc.rotateZ(Math.PI / 2);
  const g = { tire, rim, spoke, hub, disc };
  wheelCache.set(k, g);
  return g;
}

// مقاسات وبروفايل كل موديل
const CARS = {
  sedan: { L: 4.65, W: 1.78, clear: 0.2, r: 0.33, wz: 1.42, belt: 0.98, cab: [[-1.25, 0.98], [-0.85, 1.4], [0.42, 1.43], [1.1, 0.99]], hood: 0.92, trunk: 0.97, nose: 0.62, tail: 0.66, spoiler: false },
  pickup: { L: 5.3, W: 1.95, clear: 0.34, r: 0.4, wz: 1.75, belt: 1.18, cab: [[-0.35, 1.18], [-0.25, 1.85], [0.95, 1.86], [1.45, 1.2]], hood: 1.15, trunk: 1.12, nose: 0.85, tail: 0.95, bed: true },
  suv: { L: 4.85, W: 1.95, clear: 0.32, r: 0.4, wz: 1.5, belt: 1.16, cab: [[-2.25, 1.16], [-2.15, 1.82], [0.6, 1.84], [1.2, 1.18]], hood: 1.12, trunk: 1.15, nose: 0.85, tail: 0.95 },
  sport: { L: 4.45, W: 1.9, clear: 0.14, r: 0.34, wz: 1.38, belt: 0.82, cab: [[-1.1, 0.82], [-0.45, 1.22], [0.25, 1.24], [1.0, 0.84]], hood: 0.78, trunk: 0.84, nose: 0.48, tail: 0.6, spoiler: true },
  supercar: { L: 4.6, W: 2.02, clear: 0.11, r: 0.35, wz: 1.42, belt: 0.74, cab: [[-1.3, 0.76], [-0.35, 1.12], [0.2, 1.13], [1.05, 0.76]], hood: 0.66, trunk: 0.8, nose: 0.4, tail: 0.62, spoiler: true, wedge: true },
};

function buildCar(model, color) {
  const d = CARS[model] || CARS.sedan;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const paint = paintMat(color);
  const L = d.L, W = d.W, h = L / 2, y0 = d.clear + 0.12, wz = d.wz, r = d.r;
  // بروفايل الجسم السفلي مع فتحات العجل
  const arc = r + 0.07;
  const pts = [
    [-h, y0], [-h - 0.04, y0 + 0.2], [-h + 0.02, d.tail],
    { q: [-h + 0.08, d.trunk + 0.03, -h + 0.45, d.trunk] },
    [d.cab[0][0] - 0.05, d.belt],
    [d.cab[3][0] + 0.05, d.belt],
    { q: [h - 0.5, d.hood + 0.03, h - 0.15, d.hood - 0.04] },
    [h + 0.02, d.nose], [h, y0 + 0.08], [h - 0.1, y0],
    [wz + arc, y0], { arc: [wz, y0, arc, 0, Math.PI, false] },
    [-wz + arc, y0], { arc: [-wz, y0, arc, 0, Math.PI, false] },
    [-h + 0.1, y0],
  ];
  if (d.wedge) { pts[7] = [h + 0.03, d.nose - 0.05]; }
  add(body, extrudeProfile('body-' + model, pts, W, 0.09), paint, 0, 0, 0);
  // الكابينة: إزاز + سقف
  const c = d.cab;
  const cabPts = [[c[0][0], c[0][1] - 0.02], { q: [c[1][0] - 0.05, c[1][1] - 0.05, c[1][0], c[1][1]] }, [c[2][0], c[2][1]], { q: [c[3][0] - 0.2, (c[2][1] + c[3][1]) / 2 + 0.08, c[3][0], c[3][1] - 0.02] }];
  const cabW = W - 0.2;
  add(body, extrudeProfile('cab-' + model, cabPts, cabW, 0.06), MAT.glass(), 0, 0, 0);
  const roofPts = [[c[1][0] + 0.02, c[1][1] - 0.02], [c[1][0] + 0.06, c[1][1] + 0.03], [c[2][0] - 0.04, c[2][1] + 0.03], [c[2][0], c[2][1] - 0.02]];
  add(body, extrudeProfile('roof-' + model, roofPts, cabW + 0.02, 0.03), paint, 0, 0, 0);
  // عمدان الأبواب والكابينة من جوه
  const midZ = (c[1][0] + c[2][0]) / 2;
  for (const sx of [-1, 1]) {
    add(body, BOX, paint, sx * (cabW / 2 + 0.005), (d.belt + c[2][1]) / 2, midZ, 0.04, c[2][1] - d.belt, 0.09);
    add(body, BOX, MAT.plastic(), sx * (W / 2 + 0.01), d.belt - 0.02, (c[0][0] + c[3][0]) / 2, 0.02, 0.03, c[3][0] - c[0][0], false);
    // خطوط الأبواب والأوكر
    add(body, BOX, MAT.plastic(), sx * (W / 2 + 0.004), (y0 + d.belt) / 2 + 0.05, midZ, 0.012, d.belt - y0 - 0.15, 0.012, false);
    add(body, BOX, MAT.chrome(), sx * (W / 2 + 0.02), d.belt - 0.15, midZ + 0.35, 0.03, 0.03, 0.16, false);
    add(body, BOX, MAT.chrome(), sx * (W / 2 + 0.02), d.belt - 0.15, midZ - 0.55, 0.03, 0.03, 0.16, false);
    // مراية جانبية
    const mir = add(body, BOX, paint, sx * (W / 2 + 0.12), d.belt + 0.08, c[3][0] - 0.12, 0.16, 0.11, 0.08);
    mir.rotation.y = sx * 0.2;
    add(body, BOX, MAT.glass(), sx * (W / 2 + 0.12), d.belt + 0.08, c[3][0] - 0.165, 0.13, 0.08, 0.01, false);
    // فوانيس
    add(body, BOX, MAT.head(), sx * (W / 2 - 0.3), d.nose - 0.12, h + 0.04, 0.42, d.wedge ? 0.07 : 0.15, 0.04, false);
    add(body, BOX, MAT.amber(), sx * (W / 2 - 0.06), d.nose - 0.14, h + 0.02, 0.1, 0.08, 0.04, false);
    add(body, BOX, MAT.tail(), sx * (W / 2 - 0.3), d.tail - 0.1, -h - 0.05, 0.46, 0.13, 0.04, false);
  }
  add(body, BOX, MAT.interior(), 0, d.belt + 0.05, midZ - 0.1, cabW - 0.2, 0.3, 1.4, false);
  // الشبكة والاكصدامات واللوحات
  add(body, BOX, MAT.plastic(), 0, d.nose - 0.15, h + 0.035, W * 0.38, 0.16, 0.03, false);
  add(body, BOX, MAT.chrome(), 0, d.nose - 0.06, h + 0.05, W * 0.4, 0.02, 0.02, false);
  add(body, BOX, MAT.plastic(), 0, y0 + 0.1, h + 0.06, W + 0.02, 0.18, 0.12);
  add(body, BOX, MAT.plastic(), 0, y0 + 0.1, -h - 0.07, W + 0.02, 0.18, 0.12);
  add(body, BOX, MAT.plate(), 0, y0 + 0.13, h + 0.13, 0.52, 0.12, 0.01, false);
  add(body, BOX, MAT.plate(), 0, d.tail - 0.25, -h - 0.075, 0.52, 0.12, 0.01, false).rotation.y = Math.PI;
  add(body, CYL, MAT.chrome(), W / 2 - 0.35, y0 + 0.02, -h - 0.08, 0.04, 0.12, 0.04, false).rotation.x = Math.PI / 2;
  if (d.spoiler) {
    add(body, BOX, MAT.plastic(), 0, d.trunk + 0.22, -h + 0.25, W - 0.25, 0.04, 0.32);
    for (const sx of [-0.6, 0.6]) add(body, BOX, MAT.plastic(), sx, d.trunk + 0.11, -h + 0.28, 0.05, 0.22, 0.08);
  }
  if (d.bed) {
    const bz = -h + 1.05;
    add(body, BOX, MAT.plastic(), 0, d.belt - 0.15, bz, W - 0.25, 0.04, 1.9, false);
    add(body, BOX, paint, 0, d.belt + 0.05, c[0][0] - 0.06, W - 0.1, 0.3, 0.06);
  }
  if (model === 'suv') { for (const sx of [-0.65, 0.65]) add(body, BOX, MAT.chrome(), sx, c[2][1] + 0.08, midZ, 0.04, 0.04, 2.2, false); }
  // العجل
  const wheels = [];
  const wg = wheelGeos(r, 0.24);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * (W / 2 - 0.14), r, sz * wz);
    const spin = new THREE.Group(); pivot.add(spin);
    add(spin, wg.tire, MAT.rubber(), 0, 0, 0);
    add(spin, wg.rim, MAT.rim(), 0, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 5; k++) { const sp = add(spin, wg.spoke, MAT.rim(), sx * 0.06, 0, 0, 1, 1, 1, false); sp.rotation.x = k / 5 * Math.PI * 2; }
    add(spin, wg.hub, MAT.chrome(), 0, 0, 0, 1, 1, 1, false);
    add(pivot, wg.disc, MAT.disc(), -sx * 0.04, 0, 0, 1, 1, 1, false);
    body.add(pivot);
    wheels.push({ g: spin, r, front: sz > 0, pivot });
  }
  g.userData = { type: 'car', wheels, body, radius: 1.25, length: L };
  return g;
}

function buildMoto(model, color) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const paint = paintMat(color);
  const scoot = model === 'scooter', cruise = model === 'cruiser';
  const r = scoot ? 0.27 : 0.34, wb = cruise ? 0.9 : scoot ? 0.65 : 0.75;
  const wheels = [];
  for (const [z, w] of [[wb, scoot ? 0.12 : 0.14], [-wb, cruise ? 0.2 : 0.16]]) {
    const pivot = new THREE.Group(); pivot.position.set(0, r, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const wg = wheelGeos(r, w);
    add(spin, wg.tire, MAT.rubber(), 0, 0, 0);
    add(spin, wg.rim, MAT.rim(), 0, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 6; k++) { const sp = add(spin, wg.spoke, MAT.rim(), 0, 0, 0, 1, 1, 1, false); sp.rotation.x = k / 6 * Math.PI * 2; }
    add(pivot, wg.disc, MAT.disc(), 0.04, 0, 0, 1, 1, 1, false);
    body.add(pivot);
    wheels.push({ g: spin, r });
  }
  if (scoot) {
    add(body, extrudeProfile('scoot', [[-0.75, r + 0.15], [-0.85, r + 0.55], [-0.6, r + 0.8], [-0.05, r + 0.75], [0.1, r + 0.2], [0.45, r + 0.2], [0.55, r + 1.0], [0.68, r + 1.0], [0.62, r + 0.12], [-0.6, r + 0.1]], 0.42, 0.06), paint, 0, 0, 0);
    add(body, BOX, MAT.interior(), 0, r + 0.86, -0.35, 0.34, 0.08, 0.6);
  } else {
    const tank = cruise ? [[-0.15, r + 0.55], [0.0, r + 0.82], [0.55, r + 0.78], [0.65, r + 0.55]] : [[-0.1, r + 0.6], [0.05, r + 0.92], [0.5, r + 0.9], [0.75, r + 0.62]];
    add(body, extrudeProfile('tank-' + model, tank, 0.4, 0.08), paint, 0, 0, 0);
    add(body, BOX, MAT.plastic(), 0, r + 0.3, 0, 0.16, 0.16, wb * 1.6);
    add(body, BOX, MAT.disc(), 0, r + 0.35, 0.1, 0.32, 0.35, 0.4);
    add(body, BOX, MAT.interior(), 0, r + (cruise ? 0.6 : 0.82), -0.38, 0.32, 0.1, 0.62);
    add(body, CYL, MAT.chrome(), 0.17, r + 0.25, -0.35, 0.05, 0.9, 0.05, false).rotation.x = Math.PI / 2 + 0.12;
    if (!cruise) add(body, extrudeProfile('fair-' + model, [[0.55, r + 0.5], [0.6, r + 1.0], [0.85, r + 1.05], [0.95, r + 0.55]], 0.42, 0.05), paint, 0, 0, 0);
    add(body, extrudeProfile('rear-' + model, [[-wb - 0.1, r + 0.45], [-0.6, r + 0.8], [-0.2, r + 0.7], [-0.25, r + 0.55]], 0.3, 0.04), paint, 0, 0, 0);
  }
  for (const sx of [-0.04, 0.04]) { const f = add(body, CYL, MAT.chrome(), sx, r + 0.5, wb - 0.12, 0.025, 0.85, 0.025, false); f.rotation.x = -0.35; }
  add(body, BOX, MAT.plastic(), 0, r + 1.0, wb - 0.22, cruise ? 0.9 : 0.68, 0.035, 0.035);
  add(body, BOX, MAT.head(), 0, r + 0.85, wb + 0.04, 0.16, 0.13, 0.05, false);
  add(body, BOX, MAT.tail(), 0, r + 0.62, -wb - 0.08, 0.14, 0.06, 0.04, false);
  g.userData = { type: 'moto', wheels, body, radius: 0.6, length: wb * 2 + 0.6 };
  return g;
}

export const SEATS = {
  car: { x: -0.36, y: 0.24, z: 0.0, anim: 'drive' },
  moto: { x: 0, y: 0.5, z: -0.25, anim: 'ride' },
};

export function buildVehicle(model, color) {
  const spec = S.VEHICLES[model] || S.VEHICLES.sedan;
  // موديل حقيقي لو موجود
  const real = cloneCar(model, color);
  if (real) {
    const g = new THREE.Group();
    const body = new THREE.Group(); g.add(body); body.add(real.group);
    g.userData = { type: spec.type, wheels: real.wheels, body, radius: spec.type === 'moto' ? 0.6 : 1.25, real: true };
    const st = real.cfg.seat;
    if (Array.isArray(st)) g.userData.seat = { x: st[0], y: st[1], z: st[2], anim: SEATS[spec.type].anim };
    if (real.cfg.hideDriver) g.userData.hideDriver = true;
    g.userData.model = model;
    return g;
  }
  const g = spec.type === 'car' ? buildCar(model, color) : buildMoto(model, color);
  g.userData.model = model;
  return g;
}

// ======================= فيزيا السواقة =======================
export class VehicleSim {
  constructor(model, x, y, z, ry) {
    this.model = model;
    this.spec = S.VEHICLES[model];
    this.x = x; this.y = y; this.z = z; this.ry = ry;
    this.speed = 0; this.steer = 0; this.fuel = 100;
    this.pitch = 0; this.roll = 0;
  }
  update(dt, input, world) {
    const sp = this.spec, moto = sp.type === 'moto';
    let thr = input.throttle;
    if (this.fuel <= 0 && thr > 0) thr = 0;
    this.steer += (input.steer - this.steer) * Math.min(1, dt * 6);
    if (thr > 0.05) this.speed += sp.accel * thr * dt;
    else if (thr < -0.05) {
      if (this.speed > 0.5) this.speed -= sp.accel * 2.2 * -thr * dt;
      else this.speed -= sp.accel * 0.5 * -thr * dt;
    } else this.speed *= Math.max(0, 1 - dt * 0.9);
    this.speed -= this.speed * 0.08 * dt;
    this.speed = Math.max(-7, Math.min(sp.speed, this.speed));
    if (Math.abs(this.speed) < 0.05 && Math.abs(thr) < 0.05) this.speed = 0;
    const turn = this.steer * Math.max(-1, Math.min(1, this.speed / 7)) * (moto ? 1.7 : 1.35) * (1 - Math.min(0.45, Math.abs(this.speed) / 90));
    this.ry -= turn * dt;
    const step = this.speed * dt;
    const nx = this.x + Math.sin(this.ry) * step, nz = this.z + Math.cos(this.ry) * step;
    const g0 = world.groundHeight(this.x, this.z), g1 = world.groundHeight(nx, nz);
    const H = S.WORLD.HALF_SIZE - 4;
    if (S.heightAt(nx, nz) < -0.7 || (Math.abs(step) > 0.001 && (g1 - g0) / Math.abs(step) > 1.1 && g1 - g0 > 0.3) || Math.abs(nx) > H || Math.abs(nz) > H) {
      this.speed *= -0.25;
    } else {
      const p = { x: nx, z: nz };
      world.colliders.resolve(p, moto ? 0.55 : 1.15);
      const pushed = Math.hypot(p.x - nx, p.z - nz);
      if (pushed > 0.02) this.speed *= Math.max(0.2, 1 - pushed * 3);
      this.x = p.x; this.z = p.z;
    }
    const gy = world.groundHeight(this.x, this.z);
    this.y += (gy - this.y) * Math.min(1, dt * 12);
    const fx = Math.sin(this.ry) * 1.5, fz = Math.cos(this.ry) * 1.5;
    const pitch = Math.atan2(world.groundHeight(this.x - fx, this.z - fz) - world.groundHeight(this.x + fx, this.z + fz), 3);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 8);
    const roll = moto ? -this.steer * Math.min(1, Math.abs(this.speed) / 14) * 0.4 : 0;
    this.roll += (roll - this.roll) * Math.min(1, dt * 6);
  }
}

export function poseVehicle(mesh, x, y, z, ry, speed, pitch, roll, dt, steer) {
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  const ud = mesh.userData;
  ud.body.rotation.x = pitch || 0;
  ud.body.rotation.z = roll || 0;
  for (const w of ud.wheels) {
    w.g.rotation.x += (speed * dt) / w.r;
    if (w.front && w.pivot) w.pivot.rotation.y = -(steer || 0) * 0.45;
  }
}
