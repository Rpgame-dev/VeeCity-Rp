// العربيات والموتوسيكلات: الموديلات 3D + فيزيا السواقة
import * as THREE from 'three';

const S = window.SHARED;
const mcache = new Map();
function M(color, rough = 0.5, metal = 0.2, emissive) {
  const key = color + rough + metal + (emissive || '');
  let m = mcache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 1.2; }
    mcache.set(key, m);
  }
  return m;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const WHEEL = new THREE.CylinderGeometry(1, 1, 1, 18); WHEEL.rotateZ(Math.PI / 2);
const RIM = new THREE.CylinderGeometry(0.6, 0.6, 1.02, 10); RIM.rotateZ(Math.PI / 2);

function part(g, geo, mat, x, y, z, sx, sy, sz, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = shadow;
  g.add(m);
  return m;
}

// سيت السواق (مكان الشخصية جوه العربية) لكل موديل
export const SEATS = {
  car: { x: -0.38, y: 0.32, z: 0.05, anim: 'drive' },
  moto: { x: 0, y: 0.5, z: -0.2, anim: 'ride' },
};

export function buildVehicle(model, color) {
  const spec = S.VEHICLES[model] || S.VEHICLES.sedan;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const paint = M(color, 0.28, 0.55);
  const dark = M('#1a1a1a', 0.6, 0.1);
  const glass = M('#1d2b3a', 0.08, 0.6);
  const chrome = M('#cfd6dc', 0.2, 0.9);
  const tire = M('#111111', 0.9, 0);
  const head = M('#fff7d6', 0.2, 0, '#fff2c0');
  const tail = M('#ff2a2a', 0.3, 0, '#ff1a1a');
  const wheels = [];
  const addWheel = (x, y, z, r, w) => {
    const wg = new THREE.Group(); wg.position.set(x, y, z);
    part(wg, WHEEL, tire, 0, 0, 0, w, r, r);
    part(wg, RIM, chrome, 0, 0, 0, w, r, r, false);
    body.add(wg); wheels.push({ g: wg, r });
  };

  if (spec.type === 'car') {
    const dims = {
      sedan: { L: 4.5, W: 1.85, bodyH: 0.62, cabH: 0.6, cabL: 2.3, cabZ: -0.25, clear: 0.28, r: 0.36 },
      pickup: { L: 5.2, W: 1.95, bodyH: 0.75, cabH: 0.7, cabL: 1.7, cabZ: 0.55, clear: 0.42, r: 0.42 },
      suv: { L: 4.8, W: 2.0, bodyH: 0.8, cabH: 0.75, cabL: 3.0, cabZ: -0.4, clear: 0.42, r: 0.42 },
      sport: { L: 4.4, W: 1.95, bodyH: 0.5, cabH: 0.48, cabL: 1.9, cabZ: -0.35, clear: 0.2, r: 0.35 },
      supercar: { L: 4.6, W: 2.05, bodyH: 0.45, cabH: 0.42, cabL: 1.7, cabZ: -0.2, clear: 0.16, r: 0.36 },
    }[model] || {};
    const { L, W, bodyH, cabH, cabL, cabZ, clear, r } = dims;
    const by = clear + bodyH / 2 + 0.05;
    part(body, BOX, paint, 0, by, 0, W, bodyH, L);                       // الجسم
    part(body, BOX, paint, 0, by + bodyH / 2 + 0.02, L / 2 - 0.55, W - 0.1, 0.06, 1.0); // الكبوت
    const cy = by + bodyH / 2 + cabH / 2;
    part(body, BOX, glass, 0, cy, cabZ, W - 0.16, cabH, cabL);           // الإزاز
    part(body, BOX, paint, 0, cy + cabH / 2 + 0.03, cabZ, W - 0.12, 0.07, cabL - 0.25); // السقف
    for (const sx of [-1, 1]) part(body, BOX, paint, sx * (W / 2 - 0.1), cy, cabZ, 0.06, cabH, 0.12, false); // عمود
    part(body, BOX, dark, 0, clear + 0.12, L / 2 + 0.02, W + 0.02, 0.24, 0.12);   // اكصدام قدام
    part(body, BOX, dark, 0, clear + 0.12, -L / 2 - 0.02, W + 0.02, 0.24, 0.12);  // اكصدام ورا
    for (const sx of [-1, 1]) {
      part(body, BOX, head, sx * (W / 2 - 0.3), by + 0.1, L / 2 + 0.01, 0.38, 0.12, 0.05, false);
      part(body, BOX, tail, sx * (W / 2 - 0.3), by + 0.12, -L / 2 - 0.01, 0.4, 0.1, 0.05, false);
      part(body, BOX, paint, sx * (W / 2 + 0.08), cy - 0.05, cabZ + cabL / 2 - 0.1, 0.12, 0.08, 0.16, false); // مراية
    }
    part(body, BOX, M('#2a2a2a', 0.4, 0.5), 0, by - 0.05, L / 2 + 0.03, 0.8, 0.2, 0.04, false); // شبكة
    if (model === 'pickup') {
      const bedZ = -L / 2 + 1.2;
      part(body, BOX, paint, 0, by + bodyH / 2 + 0.25, bedZ - 0.95, W, 0.5, 0.08);
      for (const sx of [-1, 1]) part(body, BOX, paint, sx * (W / 2 - 0.04), by + bodyH / 2 + 0.25, bedZ, 0.08, 0.5, 2.0);
      part(body, BOX, dark, 0, by + bodyH / 2 + 0.02, bedZ, W - 0.2, 0.04, 2.0, false);
    }
    if (model === 'supercar' || model === 'sport') {
      part(body, BOX, dark, 0, by + bodyH / 2 + 0.32, -L / 2 + 0.2, W - 0.2, 0.05, 0.35);
      for (const sx of [-0.6, 0.6]) part(body, BOX, dark, sx, by + bodyH / 2 + 0.15, -L / 2 + 0.25, 0.06, 0.3, 0.06);
    }
    if (model === 'suv') part(body, BOX, dark, 0, cy + cabH / 2 + 0.1, cabZ, W - 0.3, 0.06, cabL - 0.6);
    const wx = W / 2 - 0.08, wz = L / 2 - 0.85;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addWheel(sx * wx, r, sz * wz, r, 0.28);
    g.userData = { type: 'car', wheels, body, radius: 1.25, length: L };
  } else {
    // موتوسيكل
    const scoot = model === 'scooter', cruise = model === 'cruiser';
    const r = scoot ? 0.27 : 0.34, wb = cruise ? 0.9 : scoot ? 0.65 : 0.75;
    addWheel(0, r, wb, r, scoot ? 0.12 : 0.14);
    addWheel(0, r, -wb, r, cruise ? 0.2 : 0.15);
    if (scoot) {
      part(body, BOX, paint, 0, r + 0.25, 0.05, 0.4, 0.12, 1.0);           // الأرضية
      part(body, BOX, paint, 0, r + 0.55, -0.35, 0.42, 0.55, 0.65);        // الجسم ورا
      part(body, BOX, dark, 0, r + 0.86, -0.3, 0.34, 0.1, 0.6);            // الكرسي
      part(body, BOX, paint, 0, r + 0.55, wb - 0.15, 0.36, 0.95, 0.18);   // العمود قدام
    } else {
      part(body, BOX, dark, 0, r + 0.25, 0, 0.18, 0.18, wb * 1.7);          // الشاسيه
      part(body, BOX, paint, 0, r + 0.62, 0.25, 0.42, 0.3, 0.6);            // التانك
      part(body, BOX, dark, 0, r + (cruise ? 0.55 : 0.72), -0.35, 0.34, 0.1, 0.7); // الكرسي
      part(body, BOX, chrome, 0.12, r + 0.25, -0.3, 0.08, 0.08, 0.9, false); // الشكمان
      if (!cruise) part(body, BOX, paint, 0, r + 0.75, wb - 0.25, 0.4, 0.35, 0.4); // الفيرينج
      part(body, BOX, paint, 0, r + 0.42, -wb + 0.1, 0.3, 0.12, 0.6);       // رفرف ورا
    }
    part(body, BOX, chrome, 0, r + 0.55, wb - 0.1, 0.05, 0.75, 0.05);         // الشوكة
    part(body, BOX, dark, 0, r + 1.0, wb - 0.15, cruise ? 0.9 : 0.68, 0.05, 0.05); // الجادون
    part(body, BOX, head, 0, r + 0.82, wb, 0.16, 0.14, 0.06, false);
    part(body, BOX, tail, 0, r + 0.6, -wb - 0.05, 0.14, 0.06, 0.04, false);
    g.userData = { type: 'moto', wheels, body, radius: 0.6, length: wb * 2 + 0.6 };
  }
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
  // input: throttle (-1..1), steer (-1..1)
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
      world.colliders.resolve(p, this.spec.type === 'moto' ? 0.55 : 1.15);
      const pushed = Math.hypot(p.x - nx, p.z - nz);
      if (pushed > 0.02) this.speed *= Math.max(0.2, 1 - pushed * 3);
      this.x = p.x; this.z = p.z;
    }
    const gy = world.groundHeight(this.x, this.z);
    this.y += (gy - this.y) * Math.min(1, dt * 12);
    // ميل العربية مع الأرض
    const fx = Math.sin(this.ry) * 1.5, fz = Math.cos(this.ry) * 1.5;
    const pitch = Math.atan2(world.groundHeight(this.x - fx, this.z - fz) - world.groundHeight(this.x + fx, this.z + fz), 3);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 8);
    const roll = moto ? -this.steer * Math.min(1, Math.abs(this.speed) / 14) * 0.4 : 0;
    this.roll += (roll - this.roll) * Math.min(1, dt * 6);
  }
}

// تحديث شكل العربية (العجل بيلف + الميل)
export function poseVehicle(mesh, x, y, z, ry, speed, pitch, roll, dt) {
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  const ud = mesh.userData;
  ud.body.rotation.x = pitch || 0;
  ud.body.rotation.z = roll || 0;
  for (const w of ud.wheels) w.g.rotation.x += (speed * dt) / w.r;
}
