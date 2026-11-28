// ملف مشترك بين السيرفر والعميل: خريطة المدينة، الكتالوجات، الأسعار، نظام الليفل، شكل الأرض
// بيشتغل كـ <script> في المتصفح وكـ require() في Node
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SHARED = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ======================= الشخصية =======================
  const OPTIONS = {
    body: [{ id: 'male', label: 'ولد' }, { id: 'female', label: 'بنت' }],
    hair: [
      { id: 'short', label: 'قصير' }, { id: 'long', label: 'طويل' }, { id: 'ponytail', label: 'ديل حصان' },
      { id: 'spiky', label: 'سبايكي' }, { id: 'afro', label: 'أفرو' }, { id: 'bun', label: 'كعكة' },
      { id: 'mohawk', label: 'موهوك' }, { id: 'bob', label: 'بوب' }, { id: 'bald', label: 'أصلع' },
    ],
    role: [
      { id: 'citizen', label: 'مواطن' }, { id: 'police', label: 'شرطي' }, { id: 'doctor', label: 'مسعف' },
      { id: 'merchant', label: 'تاجر' }, { id: 'farmer', label: 'مزارع' }, { id: 'adventurer', label: 'مغامر' },
      { id: 'artist', label: 'فنان' }, { id: 'chef', label: 'شيف' },
    ],
  };

  const PALETTES = {
    skin: ['#ffdbc4', '#f1c27d', '#e0ac69', '#c68642', '#a0663f', '#8d5524', '#5c3a21', '#3b2416'],
    hair: ['#1a1a1a', '#3b2314', '#6a4e2f', '#a0703a', '#e6c27a', '#f4e6c4', '#b03a2e', '#d35400',
      '#8e44ad', '#2e86de', '#16a085', '#e84393', '#bdc3c7', '#ffffff'],
    cloth: ['#ecf0f1', '#2c3e50', '#111111', '#c0392b', '#e74c3c', '#e67e22', '#f1c40f', '#27ae60',
      '#16a085', '#2980b9', '#3498db', '#8e44ad', '#e84393', '#7f8c8d', '#795548', '#d4a373'],
    car: ['#e8e8e8', '#111111', '#c0392b', '#2980b9', '#f1c40f', '#27ae60', '#7f8c8d', '#e67e22', '#8e44ad', '#1abc9c'],
  };

  // لبس 3D حقيقي: كل قطعة ليها سلوت وسعر (السعر 0 = مجاني)
  const CLOTHES = {
    // فوق
    tshirt: { slot: 'top', label: 'تيشيرت', price: 0 },
    tank: { slot: 'top', label: 'كت', price: 0 },
    dress: { slot: 'top', label: 'فستان', price: 0, female: true },
    shirt: { slot: 'top', label: 'قميص', price: 250 },
    hoodie: { slot: 'top', label: 'هودي', price: 400 },
    vest: { slot: 'top', label: 'صديري منفوخ', price: 500 },
    jacket: { slot: 'top', label: 'جاكيت', price: 700 },
    puffer: { slot: 'top', label: 'جاكيت منفوخ', price: 1000 },
    leather: { slot: 'top', label: 'جاكيت جلد', price: 1500 },
    coat: { slot: 'top', label: 'بالطو طويل', price: 1800 },
    varsity: { slot: 'top', label: 'جاكيت فارسيتي', price: 900 },
    denim: { slot: 'top', label: 'جاكيت جينز', price: 800 },
    cardigan: { slot: 'top', label: 'كارديجان', price: 600 },
    bomber: { slot: 'top', label: 'جاكيت بومبر', price: 850 },
    camo: { slot: 'top', label: 'جاكيت مموه', price: 750 },
    floral: { slot: 'top', label: 'فستان مشجر', price: 650, female: true },
    suit: { slot: 'top', label: 'بدلة', price: 2500 },
    // تحت
    jeans: { slot: 'bottom', label: 'جينز', price: 0 },
    pants: { slot: 'bottom', label: 'بنطلون', price: 0 },
    shorts: { slot: 'bottom', label: 'شورت', price: 0 },
    skirt: { slot: 'bottom', label: 'جيبة', price: 0, female: true },
    skinny: { slot: 'bottom', label: 'جينز ضيق', price: 350 },
    pleated: { slot: 'bottom', label: 'تنورة كاروهات', price: 450, female: true },
    joggers: { slot: 'bottom', label: 'ترينج', price: 300 },
    cargo: { slot: 'bottom', label: 'كارجو', price: 400 },
    // جزم
    sneakers: { slot: 'shoes', label: 'كوتشي', price: 0 },
    sandals: { slot: 'shoes', label: 'صندل', price: 100 },
    boots: { slot: 'shoes', label: 'بوت', price: 500 },
    formal: { slot: 'shoes', label: 'جزمة كلاسيك', price: 700 },
    hightops: { slot: 'shoes', label: 'كوتشي عالي', price: 550 },
    ankleboots: { slot: 'shoes', label: 'بوت نص رقبة', price: 650, female: true },
    // راس
    nohat: { slot: 'hat', label: 'من غير', price: 0 },
    cap: { slot: 'hat', label: 'كاب', price: 150 },
    beanie: { slot: 'hat', label: 'طاقية صوف', price: 150 },
    cowboy: { slot: 'hat', label: 'برنيطة كاوبوي', price: 500 },
    tophat: { slot: 'hat', label: 'برنيطة رسمي', price: 900 },
    crown: { slot: 'hat', label: 'تاج', price: 10000 },
    // نضارة
    noglasses: { slot: 'glasses', label: 'من غير', price: 0 },
    glasses: { slot: 'glasses', label: 'نضارة نظر', price: 150 },
    sunglasses: { slot: 'glasses', label: 'نضارة شمس', price: 300 },
    // إضافات
    noextra: { slot: 'extra', label: 'من غير', price: 0 },
    backpack: { slot: 'extra', label: 'شنطة ضهر', price: 450 },
    headphones: { slot: 'extra', label: 'سماعات', price: 300 },
    scarf: { slot: 'extra', label: 'كوفية', price: 350 },
    watch: { slot: 'extra', label: 'ساعة', price: 600 },
    chain: { slot: 'extra', label: 'سلسلة دهب', price: 2000 },
    handbag: { slot: 'extra', label: 'شنطة إيد', price: 700, female: true },
  };
  // إطلالات جاهزة (زي صور التصميم): بتتلبس ببلاش وقت إنشاء الشخصية أول مرة
  const LOOKS = [
    { id: 'green_hoodie', label: 'هودي أخضر', body: 'male', hair: 'short', hairColor: '#1b1410', top: 'hoodie', topColor: '#2f9e44', bottom: 'jeans', bottomColor: '#2b3a55', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' },
    { id: 'biker', label: 'جاكيت جلد', body: 'male', hair: 'short', hairColor: '#1b1410', top: 'leather', topColor: '#151515', bottom: 'pants', bottomColor: '#1c1c1e', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' },
    { id: 'red_hoodie', label: 'هودي أحمر', body: 'female', hair: 'bob', hairColor: '#141416', top: 'hoodie', topColor: '#d32f2f', bottom: 'skinny', bottomColor: '#2c4a80', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' },
    { id: 'varsity_cargo', label: 'فارسيتي وكارجو', body: 'female', hair: 'bob', hairColor: '#141416', top: 'varsity', topColor: '#151515', bottom: 'cargo', bottomColor: '#2b2b26', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' },
    { id: 'denim_look', label: 'جاكيت جينز', body: 'male', hair: 'short', hairColor: '#1b1410', top: 'denim', topColor: '#4a78b5', bottom: 'pants', bottomColor: '#1c1c1e', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'cap', hatColor: '#26307a', glasses: 'sunglasses', extra: 'noextra' },
    { id: 'camo_look', label: 'جاكيت مموه', body: 'male', hair: 'short', hairColor: '#1b1410', top: 'camo', topColor: '#6b6b3a', bottom: 'cargo', bottomColor: '#2b2b26', shoes: 'sneakers', shoesColor: '#2a2b2f', hat: 'nohat', glasses: 'noglasses', extra: 'noextra' },
  ];
  const STARTER_ITEMS = [];
  for (const l of LOOKS) for (const k of ['top', 'bottom', 'shoes', 'hat', 'glasses', 'extra']) if (l[k] && !STARTER_ITEMS.includes(l[k])) STARTER_ITEMS.push(l[k]);

  const SLOTS = [
    { id: 'top', label: 'اللبس الفوقاني', color: 'topColor' },
    { id: 'bottom', label: 'اللبس التحتاني', color: 'bottomColor' },
    { id: 'shoes', label: 'الجزمة', color: 'shoesColor' },
    { id: 'hat', label: 'الراس', color: 'hatColor' },
    { id: 'glasses', label: 'النضارة', color: null },
    { id: 'extra', label: 'إضافات', color: 'extraColor' },
  ];
  function clothesFor(slot) { return Object.keys(CLOTHES).filter(k => CLOTHES[k].slot === slot); }
  function isFreeCloth(id) { return CLOTHES[id] && CLOTHES[id].price === 0; }

  const DEFAULT_CHARACTER = {
    name: '', body: 'male', skin: PALETTES.skin[1], hair: 'short', hairColor: PALETTES.hair[1], role: 'citizen',
    top: 'tshirt', topColor: PALETTES.cloth[9], bottom: 'jeans', bottomColor: PALETTES.cloth[1],
    shoes: 'sneakers', shoesColor: PALETTES.cloth[2], hat: 'nohat', hatColor: PALETTES.cloth[2],
    glasses: 'noglasses', extra: 'noextra', extraColor: PALETTES.cloth[14],
  };

  const EMOTES = [
    { id: 'wave', label: 'سلام 👋' }, { id: 'dance', label: 'رقص 💃' }, { id: 'sit', label: 'قعدة 🪑' },
    { id: 'clap', label: 'تسقيف 👏' }, { id: 'cheer', label: 'هييه 🙌' }, { id: 'think', label: 'تفكير 🤔' },
    { id: 'handsup', label: 'إيدك فوق 🙌' },
  ];

  // ======================= الاقتصاد =======================
  const ECON = {
    START_MONEY: 3000,
    PAY_EVERY_MS: 10 * 60 * 1000,
    SALARY: { citizen: 150, police: 400, doctor: 400, merchant: 250, farmer: 200, adventurer: 200, artist: 200, chef: 250 },
    REVIVE_FEE: 50,
    HOUSE_LOOT: 1500,
    FUEL_PRICE: 1,            // دولار لكل 1% بنزين
    ARREST_REWARD: 500,
    CRYSTAL_MONEY: 40,
    ROB_COOLDOWN_MS: 20 * 60 * 1000,
    ROB_TIME_MS: 4 * 60 * 1000,
    HOUSE_ROB_COOLDOWN_MS: 30 * 60 * 1000,
    DOWN_TIME_MS: 2 * 60 * 1000,
    WANTED_MS: 8 * 60 * 1000,
    JAIL_MIN: 5, JAIL_MAX: 15,
    MAX_VEHICLES: 6,
    MAX_FURNITURE: 40,
  };

  const WEAPONS = {
    pistol: { label: 'مسدس', icon: '🔫', price: 1000, dmg: 25, rate: 0.45, range: 45 },
    rifle: { label: 'رشاش', icon: '💥', price: 5000, dmg: 14, rate: 0.12, range: 75 },
  };

  // الأكل والشرب: instant = بيتاكل في المكان (مطعم/كافيه)، غير كده بيتحط في الشنطة
  const FOOD = {
    water: { label: 'مية', icon: '💧', price: 5, thirst: 30, shop: 'supermarket' },
    soda: { label: 'كانز', icon: '🥤', price: 8, thirst: 35, shop: 'supermarket' },
    juicebox: { label: 'عصير علبة', icon: '🧃', price: 10, thirst: 40, hunger: 5, shop: 'supermarket' },
    sandwich: { label: 'ساندوتش', icon: '🥪', price: 15, hunger: 35, shop: 'supermarket' },
    chips: { label: 'شيبسي', icon: '🍟', price: 8, hunger: 15, shop: 'supermarket' },
    chocolate: { label: 'شوكولاتة', icon: '🍫', price: 10, hunger: 20, shop: 'supermarket' },
    apple: { label: 'تفاحة', icon: '🍎', price: 5, hunger: 12, thirst: 5, shop: 'supermarket' },
    medkit: { label: 'إسعافات أولية', icon: '🩹', price: 200, hp: 35, shop: 'supermarket' },
    gaswater: { label: 'مية', icon: '💧', price: 6, thirst: 30, shop: 'gas' },
    gassnack: { label: 'سناكس', icon: '🥨', price: 10, hunger: 18, shop: 'gas' },
    burger: { label: 'وجبة برجر', icon: '🍔', price: 40, hunger: 70, thirst: 30, shop: 'restaurant', instant: true },
    pizza: { label: 'بيتزا', icon: '🍕', price: 35, hunger: 65, shop: 'restaurant', instant: true },
    koshary: { label: 'كشري', icon: '🍲', price: 20, hunger: 60, shop: 'restaurant', instant: true },
    shawarma: { label: 'شاورما', icon: '🌯', price: 25, hunger: 50, shop: 'restaurant', instant: true },
    chicken: { label: 'فراخ مشوية', icon: '🍗', price: 50, hunger: 80, thirst: 10, shop: 'restaurant', instant: true },
    coffee: { label: 'قهوة', icon: '☕', price: 15, thirst: 25, shop: 'cafe', instant: true },
    tea: { label: 'شاي', icon: '🍵', price: 8, thirst: 25, shop: 'cafe', instant: true },
    juice: { label: 'عصير فريش', icon: '🍹', price: 20, thirst: 50, shop: 'cafe', instant: true },
    cake: { label: 'كيكة', icon: '🍰', price: 25, hunger: 30, shop: 'cafe', instant: true },
    croissant: { label: 'كرواسون', icon: '🥐', price: 18, hunger: 25, shop: 'cafe', instant: true },
  };

  const VEHICLES = {
    sedan: { type: 'car', label: 'سيدان', price: 15000, speed: 30, accel: 8, fuel: 0.035 },
    pickup: { type: 'car', label: 'بيك أب', price: 22000, speed: 28, accel: 7, fuel: 0.045 },
    suv: { type: 'car', label: 'جيب SUV', price: 28000, speed: 31, accel: 8, fuel: 0.05 },
    sport: { type: 'car', label: 'عربية سبور', price: 45000, speed: 42, accel: 12, fuel: 0.05 },
    supercar: { type: 'car', label: 'سوبر كار', price: 90000, speed: 50, accel: 15, fuel: 0.06 },
    scooter: { type: 'moto', label: 'سكوتر', price: 5000, speed: 24, accel: 7, fuel: 0.02 },
    sportbike: { type: 'moto', label: 'موتوسيكل سبور', price: 12000, speed: 44, accel: 13, fuel: 0.03 },
    cruiser: { type: 'moto', label: 'هارلي كروزر', price: 18000, speed: 36, accel: 10, fuel: 0.032 },
  };

  const FURNITURE = {
    sofa: { label: 'كنبة', icon: '🛋️', price: 800 },
    armchair: { label: 'فوتيه', icon: '💺', price: 450 },
    bed: { label: 'سرير', icon: '🛏️', price: 1000 },
    table: { label: 'ترابيزة', icon: '🪵', price: 300 },
    chair: { label: 'كرسي', icon: '🪑', price: 150 },
    desk: { label: 'مكتب', icon: '🗄️', price: 400 },
    tv: { label: 'تلفزيون', icon: '📺', price: 1200 },
    lamp: { label: 'أباجورة', icon: '💡', price: 200 },
    plant: { label: 'زرعة', icon: '🪴', price: 100 },
    rug: { label: 'سجادة', icon: '🟥', price: 250 },
    bookshelf: { label: 'مكتبة', icon: '📚', price: 500 },
    fridge: { label: 'تلاجة', icon: '🧊', price: 900 },
    wardrobe: { label: 'دولاب', icon: '🚪', price: 700 },
  };

  const SHOP_TYPES = {
    supermarket: { label: 'سوبر ماركت', icon: '🛒', loot: 2500, color: '#27ae60' },
    cafe: { label: 'كافيه', icon: '☕', loot: 2000, color: '#a0663f' },
    restaurant: { label: 'مطعم', icon: '🍔', loot: 3000, color: '#e67e22' },
    clothing: { label: 'محل لبس', icon: '👕', loot: 3500, color: '#8e44ad' },
    jewelry: { label: 'محل مجوهرات', icon: '💎', loot: 12000, color: '#d4af37' },
    weapons: { label: 'محل أسلحة', icon: '🔫', loot: 6000, color: '#566573' },
    cardealer: { label: 'معرض عربيات', icon: '🚗', loot: 9000, color: '#2980b9' },
    motodealer: { label: 'معرض موتوسيكلات', icon: '🏍️', loot: 6000, color: '#c0392b' },
    gas: { label: 'بنزينة', icon: '⛽', loot: 1500, color: '#f1c40f' },
  };

  // ======================= العالم =======================
  const WORLD = {
    HALF_SIZE: 600,
    WATER_LEVEL: 0,
    WALK_SPEED: 5,
    RUN_SPEED: 9.5,
    LOCAL_CHAT_RADIUS: 45,
    SPAWN: { x: 0, z: 14 },
    DAY_LENGTH_MS: 24 * 60 * 1000, // يوم كامل = 24 دقيقة
  };

  // المدينة: شبكة بلوكات 9×9، بين كل بلوك والتاني شارع
  const CITY = { PITCH: 64, HB: 25, RINGS: 4, Y: 1.2, SIDEWALK: 0.18 };
  CITY.HALF = CITY.RINGS * CITY.PITCH + 32 + 7; // آخر الشارع الخارجي = 295
  CITY.TOP = CITY.Y + CITY.SIDEWALK;

  // قوالب المباني (إحداثيات محلية: الواجهة ناحية +z)
  const SHOP_T = {
    W: 18, D: 14, H: 4.4, doorW: 3.2,
    partitionZ: -2, backDoorX: [4.2, 6.0],
    counter: { x: 0, z: 0.6 },
    safe: { x: -7.6, z: -6.0 },
    notes: [[-3, -4.6, 0.82], [2.4, -6.0, 1.26], [7.4, -3.0, 0.92], [-0.5, -6.55, 1.62], [-8.3, -2.6, 0.06]],
  };
  const HOUSE_T = { W: 11, D: 9, H: 3.2, doorW: 1.6, safe: { x: 4.4, z: -3.6 }, bounds: { x: 5, z: 4 } };

  function hash2(ix, iz) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ 0x5bd1e995;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function rngFrom(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // تحويل من إحداثيات محلية لعالمية والعكس (obj فيه x, z, theta)
  function toWorld(o, lx, lz) {
    const c = Math.cos(o.theta), s = Math.sin(o.theta);
    return { x: o.x + lx * c + lz * s, z: o.z - lx * s + lz * c };
  }
  function toLocal(o, x, z) {
    const dx = x - o.x, dz = z - o.z, c = Math.cos(o.theta), s = Math.sin(o.theta);
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }

  const SPECIAL = {
    '1,0': ['shops', 'supermarket', 'cafe'],
    '-1,0': ['shops', 'restaurant', 'clothing'],
    '0,1': ['shops', 'jewelry', 'weapons'],
    '0,-1': ['police'],
    '1,1': ['dealer', 'cardealer'],
    '-1,1': ['dealer', 'motodealer'],
    '1,-1': ['hospital'],
    '-1,-1': ['gas', 'gas1'],
    '3,3': ['gas', 'gas2'],
    '-2,2': ['park'], '2,-2': ['park'], '-3,-2': ['park'], '2,3': ['park'],
  };

  function buildLayout() {
    const P = CITY.PITCH, R = CITY.RINGS;
    const L = { blocks: [], shops: [], houses: [], gas: [], police: null, hospital: null, dealers: {}, buildings: [] };
    const shopAt = (block, type, id, lat, fwd) => {
      const p = toWorld(block, lat, fwd);
      const s = { id, type, label: SHOP_TYPES[type].label, icon: SHOP_TYPES[type].icon, x: p.x, z: p.z, theta: block.theta, block: block.key };
      L.shops.push(s);
      return s;
    };
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const key = i + ',' + j;
      const ring = Math.max(Math.abs(i), Math.abs(j));
      let kind = 'downtown', extra = [];
      if (i === 0 && j === 0) kind = 'plaza';
      else if (SPECIAL[key]) { kind = SPECIAL[key][0]; extra = SPECIAL[key].slice(1); }
      else if (ring === R) kind = 'houses';
      // الواجهة ناحية أقرب شارع رئيسي
      let fx = 0, fz = 0;
      if (Math.abs(i) >= Math.abs(j)) fx = -Math.sign(i) || 1; else fz = -Math.sign(j);
      const block = { key, i, j, ring, kind, x: i * P, z: j * P, theta: Math.atan2(fx, fz) };
      L.blocks.push(block);
      if (kind === 'shops') {
        shopAt(block, extra[0], extra[0], -12, 16.5);
        shopAt(block, extra[1], extra[1], 12, 16.5);
      } else if (kind === 'dealer') {
        const s = shopAt(block, extra[0], extra[0], 0, 16.5);
        const spawn = toWorld(block, 0, 31);
        const lot = [];
        for (let k = 0; k < 5; k++) { const q = toWorld(block, -16 + k * 8, -6); lot.push({ x: q.x, z: q.z }); }
        L.dealers[extra[0]] = { shop: s.id, spawn: { x: spawn.x, z: spawn.z, ry: block.theta + Math.PI / 2 }, lot, theta: block.theta };
      } else if (kind === 'gas') {
        const s = shopAt(block, 'gas', extra[0], 0, -12);
        const c = toWorld(block, 0, 9);
        L.gas.push({ id: extra[0], shop: s.id, x: c.x, z: c.z, theta: block.theta, w: 24, d: 13 });
      } else if (kind === 'police') {
        const st = toWorld(block, 0, 14);
        const jail = toWorld(block, 0, -11);
        const rel = toWorld(block, 0, 30);
        L.police = { x: st.x, z: st.z, theta: block.theta, jail: { x: jail.x, z: jail.z, w: 26, d: 18, theta: block.theta }, release: { x: rel.x, z: rel.z } };
      } else if (kind === 'hospital') {
        const h = toWorld(block, 0, 4);
        const sp = toWorld(block, 0, 22);
        L.hospital = { x: h.x, z: h.z, theta: block.theta, spawn: { x: sp.x, z: sp.z } };
      } else if (kind === 'houses') {
        for (const lx of [-12.5, 12.5]) for (const lz of [-16.5, 16.5]) {
          L.houses.push({ index: L.houses.length, x: block.x + lx, z: block.z + lz, theta: lz > 0 ? 0 : Math.PI, block: key });
        }
      } else if (kind === 'downtown') {
        const r = rngFrom(i * 928371 + j * 1237 + 77);
        const tall = ring <= 2 ? 1 : 0.55;
        const mode = r();
        const parcels = mode < 0.25 ? [[0, 0, 46, 46]] : mode < 0.6 ? [[0, -12, 46, 21], [0, 12, 46, 21]] : [[-12, -12, 21, 21], [12, -12, 21, 21], [-12, 12, 21, 21], [12, 12, 21, 21]];
        for (const [px, pz, w, d] of parcels) {
          const h = Math.round((12 + r() * r() * 70 * tall + r() * 10) / 3.4) * 3.4 + 0.6;
          L.buildings.push({ x: block.x + px, z: block.z + pz, w: w - r() * 4, d: d - r() * 4, h, hue: r(), block: key });
        }
      }
    }
    return L;
  }

  // ======================= الأرض =======================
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

  const LAKE = { x: 430, z: -420, r: 80 };

  function naturalHeight(x, z) {
    const dist = Math.sqrt(x * x + z * z);
    let h = fbm(x * 0.006 + 11.3, z * 0.006 - 4.1, 4) * 16 + 5;
    const ridge = 1 - Math.abs(fbm(x * 0.004 + 50, z * 0.004 + 50, 4));
    h += smoothstep(470, 600, Math.max(Math.abs(x), Math.abs(z))) * (ridge * ridge * 90 + 15);
    h += smoothstep(380, 520, dist) * fbm(x * 0.01, z * 0.01, 3) * 10;
    const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
    h = h - smoothstep(LAKE.r + 25, LAKE.r - 15, ld) * (h + 6);
    const riverZ = LAKE.z + Math.sin(x * 0.02) * 18;
    if (x > LAKE.x - 5) h = h - smoothstep(11, 4, Math.abs(z - riverZ)) * smoothstep(LAKE.x - 5, LAKE.x + 30, x) * (h + 2.5);
    return h;
  }
  function heightAt(x, z) {
    const m = Math.max(Math.abs(x), Math.abs(z));
    if (m <= CITY.HALF + 8) return CITY.Y;
    const t = smoothstep(CITY.HALF + 8, CITY.HALF + 75, m);
    return CITY.Y + (naturalHeight(x, z) - CITY.Y) * t;
  }
  // جوه بلوك (على الرصيف)؟
  function inBlock(x, z) {
    const P = CITY.PITCH, i = Math.round(x / P), j = Math.round(z / P);
    if (Math.abs(i) > CITY.RINGS || Math.abs(j) > CITY.RINGS) return false;
    return Math.abs(x - i * P) <= CITY.HB && Math.abs(z - j * P) <= CITY.HB;
  }
  // الأرض اللي بيمشي عليها اللاعب (الأرض + الرصيف)
  function groundAt(x, z) { return inBlock(x, z) ? CITY.TOP : heightAt(x, z); }

  function zoneAt(x, z) {
    const m = Math.max(Math.abs(x), Math.abs(z));
    if (m < 30) return 'الميدان';
    if (m < CITY.PITCH + 32) return 'وسط البلد';
    if (m < CITY.PITCH * 3 + 32) return 'الأبراج';
    if (m <= CITY.HALF) return 'الحي السكني';
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 30) return 'البحيرة الزرقا';
    if (m > 480) return 'الجبال';
    if (x < -340) return 'الغابة السودا';
    if (z > 340) return 'المروج الخضرا';
    return 'الريف';
  }

  // ---------- الليفل ----------
  function xpToNext(level) { return 100 + (level - 1) * 60; }
  function levelInfo(totalXp) {
    let level = 1, rest = Math.max(0, Math.floor(totalXp || 0));
    while (rest >= xpToNext(level) && level < 100) { rest -= xpToNext(level); level++; }
    return { level, xpInLevel: rest, xpNeeded: xpToNext(level) };
  }

  // ---------- التحقق من بيانات الشخصية ----------
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;
  const NAME_RE = /^[؀-ۿA-Za-z0-9_ ]{2,16}$/;
  const LEGACY_ACC = { cap: ['hat', 'cap'], hat: ['hat', 'cowboy'], glasses: ['glasses', 'glasses'], sunglasses: ['glasses', 'sunglasses'], headphones: ['extra', 'headphones'] };
  // owned: لستة اللبس اللي اللاعب اشتراه (المجاني متاح للكل)
  function sanitizeCharacter(c, owned) {
    if (!c || typeof c !== 'object') return { error: 'بيانات الشخصية غلط' };
    const out = {};
    const name = typeof c.name === 'string' ? c.name.trim().replace(/\s+/g, ' ') : '';
    if (!NAME_RE.test(name)) return { error: 'اسم الشخصية لازم يكون من 2 لـ 16 حرف (عربي أو إنجليزي أو أرقام)' };
    out.name = name;
    for (const key of ['body', 'hair', 'role']) out[key] = OPTIONS[key].some(o => o.id === c[key]) ? c[key] : DEFAULT_CHARACTER[key];
    const legacy = LEGACY_ACC[c.accessory];
    const ownSet = new Set(Array.isArray(owned) ? owned : []);
    for (const slot of SLOTS) {
      let v = c[slot.id];
      if (legacy && legacy[0] === slot.id && !v) v = legacy[1];
      const ok = CLOTHES[v] && CLOTHES[v].slot === slot.id && (CLOTHES[v].price === 0 || ownSet.has(v));
      out[slot.id] = ok ? v : DEFAULT_CHARACTER[slot.id];
    }
    for (const key of ['skin', 'hairColor', 'topColor', 'bottomColor', 'shoesColor', 'hatColor', 'extraColor']) {
      out[key] = typeof c[key] === 'string' && HEX_RE.test(c[key]) ? c[key].toLowerCase() : DEFAULT_CHARACTER[key];
    }
    return { character: out };
  }

  const LAYOUT = buildLayout();

  return {
    OPTIONS, PALETTES, CLOTHES, SLOTS, LOOKS, STARTER_ITEMS, clothesFor, isFreeCloth, DEFAULT_CHARACTER, EMOTES,
    ECON, WEAPONS, FOOD, VEHICLES, FURNITURE, SHOP_TYPES,
    WORLD, CITY, SHOP_T, HOUSE_T, LAKE, LAYOUT, toWorld, toLocal,
    xpToNext, levelInfo, heightAt, groundAt, inBlock, zoneAt, sanitizeCharacter, hash2, noise2, fbm, smoothstep, rngFrom,
  };
});
