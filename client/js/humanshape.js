// شكل راس بشري متنحت (من غير three.js عشان يتختبر لوحده)
// بناخد كورة ونشكلها: تجويف العينين، الحواجب، عضمة الخد، المناخير، البق، الدقن، والفك
// الإحداثيات: y لفوق، z لقدام (ناحية الوش)، الوحدة متر

export const HEAD_R = {
  male: [0.104, 0.128, 0.11],
  female: [0.097, 0.122, 0.105],
};

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const g3 = (x, y, z, cx, cy, cz, s) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (2 * s * s));

// بيرجع نقطة على سطح الراس لاتجاه (dx,dy,dz)
export function headPoint(female, dx, dy, dz, out = [0, 0, 0]) {
  const l = Math.hypot(dx, dy, dz) || 1;
  const x = dx / l, y = dy / l, z = dz / l;
  const front = smooth(0.05, 0.45, z);
  let d = 1;
  // تجويف العينين
  d -= 0.06 * (g3(x, y, z, 0.42, 0.08, 0.9, 0.12) + g3(x, y, z, -0.42, 0.08, 0.9, 0.12));
  // عضمة الحواجب
  d += (female ? 0.022 : 0.042) * Math.exp(-((y - 0.27) ** 2) / (2 * 0.075 ** 2)) * Math.exp(-(x * x) / (2 * 0.42 ** 2)) * front;
  // عضمة الخد
  d += (female ? 0.045 : 0.05) * (g3(x, y, z, 0.6, -0.16, 0.76, 0.19) + g3(x, y, z, -0.6, -0.16, 0.76, 0.19));
  // المناخير: قصبة من بين العينين لحد طرف المناخير
  const t = Math.max(0, Math.min(1, (0.12 - y) / 0.4));
  const sx = 0.065 + 0.055 * t;
  d += (0.018 + (female ? 0.17 : 0.2) * t * t) * Math.exp(-(x * x) / (2 * sx * sx)) * smooth(-0.41, -0.29, y) * smooth(0.3, 0.12, y) * front;
  // جناحات المناخير
  d += 0.045 * (g3(x, y, z, 0.13, -0.3, 0.9, 0.065) + g3(x, y, z, -0.13, -0.3, 0.9, 0.065));
  // منطقة البق لقدام شوية
  d += 0.075 * g3(x, y, z, 0, -0.55, 0.82, 0.22);
  // خط البق
  d -= 0.018 * Math.exp(-((y + 0.6) ** 2) / (2 * 0.022 ** 2)) * Math.exp(-(x * x) / (2 * 0.17 ** 2)) * front;
  // الدقن
  d += (female ? 0.045 : 0.075) * g3(x, y, z, 0, -0.86, 0.47, 0.16);
  // الصدغ
  d -= 0.03 * (g3(x, y, z, 0.86, 0.22, 0.38, 0.2) + g3(x, y, z, -0.86, 0.22, 0.38, 0.2));
  let px = x * d, py = y * d, pz = z * d;
  // الفك أضيق من الجمجمة
  const jt = smooth(0.0, -0.95, y);
  px *= 1 - (female ? 0.5 : 0.4) * jt * (0.35 + 0.65 * smooth(-0.3, 0.75, z));
  // زاوية الفك عند الراجل
  if (!female) px *= 1 + 0.06 * Math.exp(-((y + 0.62) ** 2) / (2 * 0.12 ** 2)) * smooth(0.6, 0.0, Math.abs(z));
  // الجبهة راجعة لورا شوية
  pz *= 1 - 0.07 * smooth(0.35, 0.95, y) * front;
  // تحت الفك مسطح (من الدقن لحد تحت الودن)
  if (py < -0.62) { const k = 0.6 + 0.4 * smooth(0.2, 0.6, z); py = -0.62 + (py + 0.62) * k; }
  // ورا تحت: بيدخل ناحية الرقبة
  if (pz < 0) pz *= 1 - 0.3 * smooth(-0.1, -0.95, y);
  // الوش مسطح شوية من الجناب
  pz *= 1 - 0.05 * smooth(0.2, 0.8, Math.abs(x)) * front;
  const R = female ? HEAD_R.female : HEAD_R.male;
  out[0] = px * R[0]; out[1] = py * R[1]; out[2] = pz * R[2];
  return out;
}

// مصفوفات الهندسة (positions, uvs, indices)
export function headArrays(female, W = 96, H = 72) {
  const pos = new Float32Array((W + 1) * (H + 1) * 3);
  const uv = new Float32Array((W + 1) * (H + 1) * 2);
  const p = [0, 0, 0];
  let k = 0, q = 0;
  for (let iy = 0; iy <= H; iy++) {
    const v = iy / H, th = v * Math.PI;
    for (let ix = 0; ix <= W; ix++) {
      const u = ix / W, ph = u * Math.PI * 2;
      const dx = -Math.cos(ph) * Math.sin(th), dy = Math.cos(th), dz = Math.sin(ph) * Math.sin(th);
      headPoint(female, dx, dy, dz, p);
      pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2];
      uv[q++] = u; uv[q++] = 1 - v;
    }
  }
  const idx = [];
  for (let iy = 0; iy < H; iy++) for (let ix = 0; ix < W; ix++) {
    const a = iy * (W + 1) + ix, b = a + W + 1, c = b + 1, d = a + 1;
    if (iy !== 0) idx.push(a, b, d);
    if (iy !== H - 1) idx.push(b, c, d);
  }
  return { pos, uv, idx };
}

// أماكن ملامح الوش (بتتحسب من نفس الشكل عشان تقعد على السطح بالظبط)
export function faceLandmarks(female) {
  const P = (x, y, z) => headPoint(female, x, y, z, [0, 0, 0]);
  return {
    eye: P(0.42, 0.08, 0.9),          // مركز تجويف العين اليمين (x موجب)
    brow: P(0.44, 0.27, 0.87),
    browIn: P(0.16, 0.25, 0.97),
    noseTip: P(0, -0.29, 0.93),
    lipTop: P(0, -0.56, 0.8),
    lipBot: P(0, -0.65, 0.74),
    mouthCorner: P(0.2, -0.6, 0.75),
    ear: P(1, 0.02, -0.06),
    chin: P(0, -0.86, 0.47),
  };
}

// ======================= الشعر =======================
// الشعر قشرة فوق شكل الراس بالظبط: بنمشي من فوق الراس لتحت لحد "خط الشعر" في كل اتجاه
// a: الزاوية حوالين الراس (0 = قدام ناحية الوش، موجب = شمال الشخصية x+)
const lerpKeys = (K, x) => {
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (x <= K[i][0]) { const t = (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); const s = t * t * (3 - 2 * t); return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * s; }
  return K[K.length - 1][1];
};
export const HAIR_STYLES = {
  // قصير مليان: حجم فوق وقُصة لقدام، الجناب خفيفة فوق الودن، والقفا لحد الرقبة
  short: {
    edge: (a) => lerpKeys([[0, 0.8], [0.55, 0.88], [0.9, 1.08], [1.12, 1.52], [1.3, 1.5], [1.42, 1.2], [1.85, 1.25], [2.3, 2.15], [Math.PI, 2.5]], Math.abs(a)),
    thick: (a, th, t) => {
      const top = 0.009 + 0.026 * smooth(1.4, 0.2, th);
      const quiff = 0.012 * Math.max(0, Math.cos(a)) ** 2 * smooth(0.25, 0.6, th) * smooth(1.0, 0.65, th);
      return (top + quiff) * (0.25 + 0.75 * smooth(1, 0.72, t));
    },
  },
  // تحت الكاب/البرنيطة: نفس القصة بس لازقة في الراس
  flat: {
    edge: (a) => HAIR_STYLES.short.edge(a),
    thick: (a, th, t) => 0.005 * (0.4 + 0.6 * smooth(1, 0.7, t)),
  },
  // بوب لحد الدقن بفرق جنب: الشعر بيغطي الودان وبينزل مستقيم وبيقفل لجوه تحت
  bob: {
    drop: 0.125,
    edge: (a) => {
      // فتحة الوش: خط الشعر فوق الجبهة، مايل ناحية x+ (الفرق على الناحية التانية)
      const front = 0.72 + 0.42 * smooth(-0.05, 0.75, a) - 0.04 * smooth(0, -0.6, a);
      const side = 1.6 + 1.0;
      return front + (side - front) * smooth(0.82 + 0.12 * (a > 0), 1.2 + 0.1 * (a > 0), Math.abs(a));
    },
    thick: (a, th, t) => 0.011 + 0.008 * smooth(1.2, 0.3, th) + 0.008 * smooth(-0.2, 0.5, a) * smooth(1.2, 0.5, th) * smooth(0, 0.6, Math.cos(a)),
  },
};

export function hairArrays(female, style, NA = 72, NV = 34) {
  const S = HAIR_STYLES[style];
  const R = female ? HEAD_R.female : HEAD_R.male;
  const pos = new Float32Array((NA + 1) * (NV + 1) * 3), uv = new Float32Array((NA + 1) * (NV + 1) * 2);
  const P = [0, 0, 0];
  let k = 0, q = 0;
  for (let iv = 0; iv <= NV; iv++) {
    const t = iv / NV;
    for (let ia = 0; ia <= NA; ia++) {
      const a = -Math.PI + (ia / NA) * Math.PI * 2;
      const sLow = S.edge(a);
      const s = t * sLow;
      const th = S.drop ? Math.min(s, 1.62) : s;
      const dx = Math.sin(th) * Math.sin(a), dy = Math.cos(th), dz = Math.sin(th) * Math.cos(a);
      headPoint(female, dx, dy, dz, P);
      let nx = P[0] / (R[0] * R[0]), ny = P[1] / (R[1] * R[1]), nz = P[2] / (R[2] * R[2]);
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const T = S.thick(a, th, s > 1.62 ? 1 : t);
      let x = P[0] + nx * T, y = P[1] + ny * T, z = P[2] + nz * T;
      if (s > 1.62 && S.drop) {
        // الجزء اللي نازل مستقيم تحت الودن
        const f = Math.min(1, (s - 1.62) / (sLow - 1.62 || 1));
        y -= f * S.drop;
        const flare = 1 + 0.05 * Math.sin(Math.PI * Math.min(1, f * 1.3)) - 0.1 * smooth(0.82, 1, f);
        x *= flare; z *= flare;
      }
      pos[k++] = x; pos[k++] = y; pos[k++] = z;
      uv[q++] = (ia / NA) * 10; uv[q++] = t;
    }
  }
  const idx = [];
  for (let iv = 0; iv < NV; iv++) for (let ia = 0; ia < NA; ia++) {
    const p0 = iv * (NA + 1) + ia, p1 = p0 + NA + 1;
    idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
  }
  return { pos, uv, idx };
}
