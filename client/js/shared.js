// ملف مشترك بين السيرفر والعميل: خيارات الشخصية، نظام الليفل، وشكل الأرض
// بيشتغل كـ <script> في المتصفح وكـ require() في Node
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SHARED = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPTIONS = {
    body: [
      { id: 'male', label: 'ولد' },
      { id: 'female', label: 'بنت' },
    ],
    hair: [
      { id: 'short', label: 'قصير' },
      { id: 'long', label: 'طويل' },
      { id: 'ponytail', label: 'ديل حصان' },
      { id: 'spiky', label: 'سبايكي' },
      { id: 'afro', label: 'أفرو' },
      { id: 'bun', label: 'كعكة' },
      { id: 'mohawk', label: 'موهوك' },
      { id: 'bald', label: 'أصلع' },
    ],
    top: [
      { id: 'tshirt', label: 'تيشيرت' },
      { id: 'hoodie', label: 'هودي' },
      { id: 'jacket', label: 'جاكيت' },
      { id: 'tank', label: 'كت' },
      { id: 'suit', label: 'بدلة' },
      { id: 'dress', label: 'فستان' },
    ],
    bottom: [
      { id: 'pants', label: 'بنطلون' },
      { id: 'jeans', label: 'جينز' },
      { id: 'shorts', label: 'شورت' },
      { id: 'skirt', label: 'جيبة' },
    ],
    accessory: [
      { id: 'none', label: 'ولا حاجة' },
      { id: 'glasses', label: 'نضارة' },
      { id: 'sunglasses', label: 'نضارة شمس' },
      { id: 'cap', label: 'كاب' },
      { id: 'hat', label: 'برنيطة' },
      { id: 'headphones', label: 'سماعات' },
    ],
    role: [
      { id: 'citizen', label: 'مواطن' },
      { id: 'merchant', label: 'تاجر' },
      { id: 'police', label: 'شرطي' },
      { id: 'doctor', label: 'دكتور' },
      { id: 'farmer', label: 'مزارع' },
      { id: 'adventurer', label: 'مغامر' },
      { id: 'artist', label: 'فنان' },
      { id: 'chef', label: 'شيف' },
    ],
  };

  const PALETTES = {
    skin: ['#ffdbc4', '#f1c27d', '#e0ac69', '#c68642', '#a0663f', '#8d5524', '#5c3a21', '#3b2416'],
    hair: ['#1a1a1a', '#3b2314', '#6a4e2f', '#a0703a', '#e6c27a', '#f4e6c4', '#b03a2e', '#d35400',
      '#8e44ad', '#2e86de', '#16a085', '#e84393', '#bdc3c7', '#ffffff'],
    cloth: ['#ecf0f1', '#2c3e50', '#111111', '#c0392b', '#e74c3c', '#e67e22', '#f1c40f', '#27ae60',
      '#16a085', '#2980b9', '#3498db', '#8e44ad', '#e84393', '#7f8c8d', '#795548', '#d4a373'],
  };

  const DEFAULT_CHARACTER = {
    name: '', body: 'male', skin: PALETTES.skin[1], hair: 'short', hairColor: PALETTES.hair[1],
    top: 'tshirt', topColor: PALETTES.cloth[9], bottom: 'jeans', bottomColor: PALETTES.cloth[1],
    shoesColor: PALETTES.cloth[2], accessory: 'none', role: 'citizen',
  };

  const EMOTES = [
    { id: 'wave', label: 'سلام 👋' },
    { id: 'dance', label: 'رقص 💃' },
    { id: 'sit', label: 'قعدة 🪑' },
    { id: 'clap', label: 'تسقيف 👏' },
    { id: 'cheer', label: 'هييه 🙌' },
    { id: 'think', label: 'تفكير 🤔' },
  ];

  const WORLD = {
    HALF_SIZE: 200,          // العالم من -200 لـ 200
    WATER_LEVEL: 0,
    WALK_SPEED: 5,
    RUN_SPEED: 9.5,
    LOCAL_CHAT_RADIUS: 45,
    SPAWN: { x: 0, z: 14 },
    DAY_LENGTH_MS: 20 * 60 * 1000, // يوم كامل = 20 دقيقة
  };

  // ---------- الليفل ----------
  // الـ XP المطلوب عشان تطلع من ليفل L لليفل اللي بعده
  function xpToNext(level) { return 100 + (level - 1) * 60; }
  function levelInfo(totalXp) {
    let level = 1, rest = Math.max(0, Math.floor(totalXp || 0));
    while (rest >= xpToNext(level) && level < 100) { rest -= xpToNext(level); level++; }
    return { level, xpInLevel: rest, xpNeeded: xpToNext(level) };
  }

  // ---------- شكل الأرض (نفس الحسبة على السيرفر والعميل) ----------
  function hash2(ix, iz) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ 0x5bd1e995;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise2(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    const ux = smooth(fx), uz = smooth(fz);
    return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
  }
  function fbm(x, z, oct) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { v += amp * noise2(x * f, z * f); f *= 2.03; amp *= 0.5; }
    return v;
  }
  function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  const LAKE = { x: 70, z: -75, r: 38 };
  const TOWN_RADIUS = 48;

  function heightAt(x, z) {
    const dist = Math.sqrt(x * x + z * z);
    let h = fbm(x * 0.012 + 11.3, z * 0.012 - 4.1, 4) * 9 + 3;          // تلال
    const ridge = 1 - Math.abs(fbm(x * 0.006 + 50, z * 0.006 + 50, 4));  // جبال
    h += smoothstep(110, 185, dist) * (ridge * ridge * 70 + 10);
    // البحيرة
    const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
    h = h - smoothstep(LAKE.r + 18, LAKE.r - 10, ld) * (h + 5.5);
    // نهر صغير طالع من البحيرة
    const riverZ = LAKE.z + Math.sin(x * 0.03) * 12;
    const rd = Math.abs(z - riverZ);
    if (x > LAKE.x - 5 && x < 190) h = h - smoothstep(9, 3, rd) * smoothstep(LAKE.x - 5, LAKE.x + 20, x) * (h + 2.5);
    // تسوية المدينة
    const t = smoothstep(TOWN_RADIUS - 10, TOWN_RADIUS + 15, dist);
    h = 1.2 + (h - 1.2) * t;
    return h;
  }

  function zoneAt(x, z) {
    const dist = Math.hypot(x, z);
    if (dist < TOWN_RADIUS + 5) return 'ساحة المدينة';
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 20) return 'البحيرة الزرقا';
    if (dist > 125) return 'الجبال';
    if (x < -40 && z < 40) return 'الغابة السودا';
    if (z > 60) return 'المروج الخضرا';
    return 'الريف';
  }

  // ---------- التحقق من بيانات الشخصية ----------
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;
  const NAME_RE = /^[؀-ۿA-Za-z0-9_ ]{2,16}$/;
  function sanitizeCharacter(c) {
    if (!c || typeof c !== 'object') return { error: 'بيانات الشخصية غلط' };
    const out = {};
    const name = typeof c.name === 'string' ? c.name.trim().replace(/\s+/g, ' ') : '';
    if (!NAME_RE.test(name)) return { error: 'اسم الشخصية لازم يكون من 2 لـ 16 حرف (عربي أو إنجليزي أو أرقام)' };
    out.name = name;
    for (const key of ['body', 'hair', 'top', 'bottom', 'accessory', 'role']) {
      const list = OPTIONS[key];
      out[key] = list.some(o => o.id === c[key]) ? c[key] : DEFAULT_CHARACTER[key];
    }
    const colorKeys = { skin: 'skin', hairColor: 'hair', topColor: 'cloth', bottomColor: 'cloth', shoesColor: 'cloth' };
    for (const key of Object.keys(colorKeys)) {
      out[key] = typeof c[key] === 'string' && HEX_RE.test(c[key]) ? c[key].toLowerCase() : DEFAULT_CHARACTER[key];
    }
    return { character: out };
  }

  return {
    OPTIONS, PALETTES, DEFAULT_CHARACTER, EMOTES, WORLD, LAKE, TOWN_RADIUS,
    xpToNext, levelInfo, heightAt, zoneAt, sanitizeCharacter, hash2, noise2, fbm, smoothstep,
  };
});
