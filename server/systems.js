'use strict';
// أنظمة اللعب: الفلوس، المحلات، السرقة، الشرطة والسجن، السلاح والإصابة والإسعاف،
// العربيات والبنزين، البيوت والأثاث، الأكل والشرب، اللبس، والأدمن
const S = require('../client/js/shared.js');
const E = S.ECON;
const L = S.LAYOUT;

function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function r2(n) { return Math.round(n * 100) / 100; }
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

// بيانات اللعب المحفوظة لكل حساب (بتتصلح لو فيها حاجة ناقصة أو غلط)
function normGame(g) {
  g = g && typeof g === 'object' ? g : {};
  const food = {};
  if (g.food && typeof g.food === 'object') for (const k of Object.keys(g.food)) if (S.FOOD[k]) food[k] = clamp(Math.floor(num(g.food[k], 0)), 0, 50);
  const furnInv = {};
  if (g.furnInv && typeof g.furnInv === 'object') for (const k of Object.keys(g.furnInv)) if (S.FURNITURE[k]) furnInv[k] = clamp(Math.floor(num(g.furnInv[k], 0)), 0, 50);
  const uniq = (arr, cat) => [...new Set((Array.isArray(arr) ? arr : []).filter(x => cat[x]))];
  let nextUid = Math.max(1, Math.floor(num(g.nextUid, 1)));
  const vehicles = (Array.isArray(g.vehicles) ? g.vehicles : []).filter(v => v && S.VEHICLES[v.model]).slice(0, E.MAX_VEHICLES).map(v => {
    const uid = Math.floor(num(v.uid, 0)) || nextUid++;
    nextUid = Math.max(nextUid, uid + 1);
    return { uid, model: v.model, color: HEX_RE.test(v.color) ? v.color : '#e8e8e8', fuel: clamp(num(v.fuel, 100), 0, 100), x: num(v.x, null), y: num(v.y, null), z: num(v.z, null), ry: num(v.ry, 0) };
  });
  const furniture = (Array.isArray(g.furniture) ? g.furniture : []).filter(f => f && S.FURNITURE[f.item]).slice(0, E.MAX_FURNITURE).map(f => {
    const uid = Math.floor(num(f.uid, 0)) || nextUid++;
    nextUid = Math.max(nextUid, uid + 1);
    return { uid, item: f.item, x: clamp(num(f.x, 0), -S.HOUSE_T.bounds.x, S.HOUSE_T.bounds.x), z: clamp(num(f.z, 0), -S.HOUSE_T.bounds.z, S.HOUSE_T.bounds.z), ry: num(f.ry, 0) };
  });
  return {
    money: Math.max(0, Math.floor(num(g.money, E.START_MONEY))),
    hp: clamp(num(g.hp, 100), 0, 100), hunger: clamp(num(g.hunger, 100), 0, 100), thirst: clamp(num(g.thirst, 100), 0, 100),
    food, weapons: uniq(g.weapons, S.WEAPONS), clothes: uniq(g.clothes, S.CLOTHES), vehicles, furniture, furnInv,
    jailUntil: num(g.jailUntil, 0), wantedUntil: num(g.wantedUntil, 0), banned: !!g.banned, payAcc: num(g.payAcc, 0), nextUid,
  };
}

// مساحات المباني (عشان الكريستالات متطلعش جوه حيطة)
const STRUCTS = [];
for (const b of L.buildings) STRUCTS.push([b.x - b.w / 2 - 1, b.z - b.d / 2 - 1, b.x + b.w / 2 + 1, b.z + b.d / 2 + 1]);
for (const blk of L.blocks) if (['police', 'hospital', 'dealer', 'shops', 'gas', 'houses'].includes(blk.kind)) STRUCTS.push([blk.x - 26, blk.z - 26, blk.x + 26, blk.z + 26]);

const shopDef = new Map(L.shops.map(s => [s.id, s]));
const gasByShop = new Map(L.gas.map(g => [g.shop, g]));

function localIn(obj, x, z, hw, hd) { const l = S.toLocal(obj, x, z); return Math.abs(l.x) <= hw && Math.abs(l.z) <= hd; }
function distLocal(obj, lx, lz, x, z) { const w = S.toWorld(obj, lx, lz); return Math.hypot(w.x - x, w.z - z); }

function installSystems(Game) {
  const P = Game.prototype;

  P.initSystems = function () {
    this.byPlayerId = new Map();
    this.vehicles = new Map();
    this.alerts = new Map();
    this.nextAlertId = 1;
    this.shops = new Map(L.shops.map(s => [s.id, { def: s, cooldownUntil: 0, rob: null }]));
    this.houses = new Map(L.houses.map(h => [h.index, { def: h, ownerId: null, ownerName: '', doorOpen: false, brokenBy: null, brokenUntil: 0, robCooldownUntil: 0, furniture: null }]));
    this.housesReady = this.store.listHouseOwners().then(list => {
      for (const o of list) { const h = this.houses.get(o.index); if (h) { h.ownerId = o.id; h.ownerName = o.name; } }
    }).catch(e => console.error('houses load', e.message));
  };

  P.insideStructure = function (x, z) {
    for (const r of STRUCTS) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true;
    return false;
  };
  P.jailSpot = function () {
    const j = L.police.jail;
    const w = S.toWorld(j, (Math.random() - 0.5) * (j.w - 6), (Math.random() - 0.5) * (j.d - 6));
    return { x: w.x, z: w.z, ry: 0 };
  };

  // ================= فلوس وإحصائيات =================
  P.addMoney = function (s, amount, reason) {
    const g = s.account.game;
    g.money = Math.max(0, Math.floor(g.money + amount));
    this.send(s, { t: 'money', money: g.money, delta: Math.floor(amount), reason: reason || '' });
  };
  P.sendStats = function (s) {
    const g = s.account.game;
    s.lastStats = `${Math.round(g.hp)}|${Math.round(g.hunger)}|${Math.round(g.thirst)}`;
    this.send(s, { t: 'stats', money: g.money, hp: Math.round(g.hp), hunger: Math.round(g.hunger), thirst: Math.round(g.thirst) });
  };
  P.myVehicles = function (s) {
    return s.account.game.vehicles.map(v => {
      const key = `${s.account.id}:${v.uid}`;
      const live = this.vehicles.get(key);
      return { key, uid: v.uid, model: v.model, color: v.color, fuel: Math.round(live ? live.fuel : v.fuel) };
    });
  };
  P.sendInv = function (s) {
    const g = s.account.game;
    this.send(s, { t: 'inv', food: g.food, weapons: g.weapons, clothes: g.clothes, vehicles: this.myVehicles(s), furnInv: g.furnInv, furniture: g.furniture, money: g.money });
  };

  P.playerFlags = function (s) {
    const p = s.player, g = s.account.game, now = Date.now();
    const v = p.vehicle ? this.vehicles.get(p.vehicle) : null;
    return {
      admin: s.isAdmin, weapon: p.weapon, veh: v ? { key: v.key, model: v.model, color: v.color } : null,
      down: !!p.downUntil, wanted: g.wantedUntil > now, jailed: g.jailUntil > now, invis: !!p.invis,
    };
  };
  P.pflags = function (s) {
    if (!s.player) return;
    const msg = Object.assign({ t: 'pflags', id: s.player.id }, this.playerFlags(s));
    this.broadcastAbout(s, msg);
    this.send(s, msg);
  };

  P.welcomeExtras = function (s) {
    const g = s.account.game;
    const isPolice = s.account.character.role === 'police' || s.isAdmin;
    return {
      me: {
        money: g.money, hp: Math.round(g.hp), hunger: Math.round(g.hunger), thirst: Math.round(g.thirst), food: g.food, weapons: g.weapons,
        clothes: g.clothes, vehicles: this.myVehicles(s), furnInv: g.furnInv, furniture: g.furniture, houseIndex: s.account.houseIndex,
        jailUntil: g.jailUntil, wantedUntil: g.wantedUntil, isAdmin: s.isAdmin, god: s.player.god, downUntil: s.player.downUntil,
      },
      vehicles: [...this.vehicles.values()].map(v => this.vehPublic(v)),
      houses: [...this.houses.values()].filter(h => h.ownerId).map(h => ({ index: h.def.index, owner: h.ownerName, open: h.doorOpen })),
      shops: [...this.shops.values()].map(sh => ({ id: sh.def.id, robbing: !!sh.rob })),
      alerts: isPolice ? [...this.alerts.values()] : [],
    };
  };

  P.maxSpeedFor = function (s) {
    const p = s.player;
    if (p.vehicle) { const v = this.vehicles.get(p.vehicle); if (v) return S.VEHICLES[v.model].speed * 1.15; }
    return S.WORLD.RUN_SPEED;
  };

  P.positionLocked = function (s, x, z) {
    const p = s.player, g = s.account.game;
    if (p.downUntil && Math.hypot(x - p.x, z - p.z) > 1.2) return true;
    if (g.jailUntil > Date.now()) {
      const j = L.police.jail;
      if (!localIn(j, x, z, j.w / 2 - 0.5, j.d / 2 - 0.5)) return true;
    }
    return false;
  };

  P.afterMove = function (s, dist) {
    const p = s.player;
    if (!p.vehicle) return;
    const v = this.vehicles.get(p.vehicle);
    if (!v) { p.vehicle = null; return; }
    v.x = p.x; v.y = p.y; v.z = p.z; v.ry = p.ry;
    if (dist > 0.01 && v.fuel > 0) {
      v.fuel = Math.max(0, v.fuel - dist * S.VEHICLES[v.model].fuel);
      const now = Date.now();
      if (v.fuel === 0 || now - (v.lastFuelMsg || 0) > 2000) { v.lastFuelMsg = now; this.send(s, { t: 'veh_fuel', key: v.key, fuel: r2(v.fuel) }); }
    }
  };

  P.teleport = function (s, x, z, ry) {
    const p = s.player;
    if (!p) return;
    if (p.vehicle) this.exitVehicle(s);
    p.x = x; p.z = z; p.y = Math.max(S.groundAt(x, z), S.WORLD.WATER_LEVEL - 1.05);
    if (ry !== undefined) p.ry = ry;
    p.lastMoveAt = Date.now(); p.dirty = true;
    this.send(s, { t: 'teleport', x: p.x, y: p.y, z: p.z, ry: p.ry });
  };

  P.setWanted = function (s) {
    if (s.isAdmin) return;
    const g = s.account.game;
    const was = g.wantedUntil > Date.now();
    g.wantedUntil = Date.now() + E.WANTED_MS;
    s.wantedFlag = true;
    if (!was) { this.pflags(s); this.toast(s, '🚨 انت مطلوب للشرطة دلوقتي!', 'err'); }
  };

  // ================= تنبيهات الشرطة (GPS) =================
  P.createAlert = function (kind, label, x, z) {
    const a = { id: this.nextAlertId++, kind, label, x: r2(x), z: r2(z), at: Date.now() };
    this.alerts.set(a.id, a);
    for (const o of this.sessions) if (o.player && (o.account.character.role === 'police' || o.isAdmin)) this.send(o, { t: 'alert', alert: a });
    return a.id;
  };
  P.endAlert = function (id) {
    if (!id || !this.alerts.has(id)) return;
    this.alerts.delete(id);
    this.broadcast({ t: 'alert_end', id });
  };

  // ================= الدخول والخروج =================
  P.onPlayerJoined = function (s) {
    const g = s.account.game, p = s.player;
    this.byPlayerId.set(p.id, s);
    if (g.hp <= 0) {
      const h = L.hospital.spawn; p.x = h.x; p.z = h.z; p.y = S.groundAt(h.x, h.z); g.hp = 60;
    }
    s.wantedFlag = g.wantedUntil > Date.now();
    s.statsAcc = 0;
    // نطلّع عربيات اللاعب في الخريطة
    const dealer = L.dealers.cardealer.spawn;
    g.vehicles.forEach((v, i) => {
      const key = `${s.account.id}:${v.uid}`;
      if (this.vehicles.has(key)) return;
      const x = v.x === null ? dealer.x : v.x, z = v.z === null ? dealer.z + i * 7 : v.z;
      const veh = { key, ownerId: s.account.id, owner: s.account.character.name, uid: v.uid, model: v.model, color: v.color, fuel: v.fuel, x, y: v.y === null ? S.groundAt(x, z) : v.y, z, ry: v.ry || 0, driver: null };
      this.vehicles.set(key, veh);
      this.broadcast({ t: 'veh_spawn', v: this.vehPublic(veh) }, s);
    });
  };

  P.beforeSave = function (s) {
    const g = s.account.game;
    for (const v of g.vehicles) {
      const live = this.vehicles.get(`${s.account.id}:${v.uid}`);
      if (live) { v.x = r2(live.x); v.y = r2(live.y); v.z = r2(live.z); v.ry = r2(live.ry); v.fuel = r2(live.fuel); }
    }
    g.hp = r2(g.hp); g.hunger = r2(g.hunger); g.thirst = r2(g.thirst);
  };

  P.onPlayerLeaving = function (s) {
    const p = s.player;
    if (p.vehicle) this.exitVehicle(s, true);
    this.beforeSave(s);
    for (const v of [...this.vehicles.values()]) {
      if (v.ownerId === s.account.id) {
        if (v.driver && v.driver !== s) { const d = v.driver; d.player.vehicle = null; v.driver = null; this.pflags(d); }
        this.vehicles.delete(v.key);
        this.broadcast({ t: 'veh_despawn', key: v.key });
      }
    }
    for (const sh of this.shops.values()) if (sh.rob && sh.rob.sid === s) this.failRobbery(sh, 'اللص خرج من اللعبة');
    this.byPlayerId.delete(p.id);
  };

  // ================= كل ثانية =================
  P.systemsSecond = function () {
    const now = Date.now();
    for (const s of this.sessions) {
      const p = s.player;
      if (!p) continue;
      const g = s.account.game;
      // جوع وعطش وصحة
      if (!p.downUntil && !s.isAdmin) {
        g.hunger = Math.max(0, g.hunger - 1 / 72);
        g.thirst = Math.max(0, g.thirst - 1 / 48);
        if (g.hunger <= 0 || g.thirst <= 0) {
          g.hp -= 0.12;
          if (g.hp <= 0) { g.hp = 0; this.setDown(s, 'جوع وعطش'); }
        } else if (g.hunger > 50 && g.thirst > 50 && g.hp < 100) g.hp = Math.min(100, g.hp + 1 / 12);
      }
      s.statsAcc = (s.statsAcc || 0) + 1;
      if (s.statsAcc >= 5) {
        s.statsAcc = 0;
        const key = `${Math.round(g.hp)}|${Math.round(g.hunger)}|${Math.round(g.thirst)}`;
        if (key !== s.lastStats) this.sendStats(s);
      }
      // المرتب
      if (g.jailUntil <= now) {
        g.payAcc += 1000;
        if (g.payAcc >= E.PAY_EVERY_MS) {
          g.payAcc = 0;
          const sal = E.SALARY[s.account.character.role] || 150;
          this.addMoney(s, sal, '💵 المرتب');
        }
      }
      // انتهاء الإصابة = موت
      if (p.downUntil && p.downUntil <= now) {
        p.downUntil = 0; g.hp = 100; g.hunger = Math.max(g.hunger, 40); g.thirst = Math.max(g.thirst, 40);
        const h = L.hospital.spawn;
        this.teleport(s, h.x + (Math.random() - 0.5) * 4, h.z + (Math.random() - 0.5) * 4);
        p.anim = 'idle';
        this.pflags(s); this.sendStats(s);
        this.send(s, { t: 'died' });
      }
      // خروج من السجن
      if (g.jailUntil && g.jailUntil <= now) {
        g.jailUntil = 0;
        const r = L.police.release;
        this.teleport(s, r.x, r.z);
        this.pflags(s);
        this.toast(s, '🔓 خلصت مدة السجن، انت حر دلوقتي', 'ok');
      }
      // انتهاء "مطلوب"
      if (s.wantedFlag && g.wantedUntil <= now) { s.wantedFlag = false; this.pflags(s); }
    }
    // السرقات الشغالة
    for (const sh of this.shops.values()) {
      if (!sh.rob) continue;
      const r = sh.rob, rs = r.sid;
      if (now - r.startedAt > E.ROB_TIME_MS) this.failRobbery(sh, 'الوقت خلص');
      else if (!rs.player || rs.player.downUntil || rs.account.game.jailUntil > now) this.failRobbery(sh, 'اللص اتصاب أو اتقبض عليه');
      else if (Math.hypot(rs.player.x - sh.def.x, rs.player.z - sh.def.z) > 90) this.failRobbery(sh, 'اللص هرب من غير الفلوس');
    }
    // البيوت المكسورة بتتقفل تاني
    for (const h of this.houses.values()) {
      if (h.brokenBy && h.brokenUntil <= now) {
        h.brokenBy = null; h.doorOpen = false;
        this.broadcast({ t: 'door', house: h.def.index, open: false });
        if (h.alertId) { this.endAlert(h.alertId); h.alertId = null; }
      }
    }
  };

  // ================= الإصابة والموت والإسعاف =================
  P.setDown = function (s, why) {
    const p = s.player;
    if (!p || p.downUntil) return;
    if (p.vehicle) this.exitVehicle(s);
    p.downUntil = Date.now() + E.DOWN_TIME_MS;
    p.anim = 'down'; p.action = null;
    s.account.game.hp = 0;
    this.pflags(s); this.sendStats(s);
    this.send(s, { t: 'down', until: p.downUntil, why: why || '' });
    for (const o of this.sessions) {
      if (o.player && o !== s && (o.account.character.role === 'doctor' || o.isAdmin)) this.send(o, { t: 'toast', msg: `🚑 ${s.account.character.name} مصاب ومحتاج إسعاف!`, kind: 'err' });
    }
  };

  // ================= العربيات =================
  P.vehPublic = function (v) {
    return { key: v.key, owner: v.owner, model: v.model, color: v.color, x: r2(v.x), y: r2(v.y), z: r2(v.z), ry: r2(v.ry), driven: !!v.driver };
  };
  P.exitVehicle = function (s, silent) {
    const p = s.player;
    const v = p.vehicle ? this.vehicles.get(p.vehicle) : null;
    p.vehicle = null;
    if (!v) return;
    v.driver = null;
    v.x = p.x; v.y = p.y; v.z = p.z; v.ry = p.ry;
    this.broadcast({ t: 'veh_park', v: this.vehPublic(v) });
    if (!silent) this.pflags(s);
  };
  P.createVehicle = function (s, model, color, spawn) {
    const g = s.account.game;
    const rec = { uid: g.nextUid++, model, color, fuel: 100, x: spawn.x, y: S.groundAt(spawn.x, spawn.z), z: spawn.z, ry: spawn.ry || 0 };
    g.vehicles.push(rec);
    const key = `${s.account.id}:${rec.uid}`;
    const veh = { key, ownerId: s.account.id, owner: s.account.character.name, uid: rec.uid, model, color, fuel: 100, x: rec.x, y: rec.y, z: rec.z, ry: rec.ry, driver: null };
    this.vehicles.set(key, veh);
    this.broadcast({ t: 'veh_spawn', v: this.vehPublic(veh) });
    return veh;
  };

  // ================= السرقة =================
  P.failRobbery = function (sh, why) {
    const r = sh.rob;
    sh.rob = null;
    sh.cooldownUntil = Date.now() + 5 * 60 * 1000;
    this.broadcast({ t: 'shop_state', id: sh.def.id, robbing: false });
    if (r) {
      this.endAlert(r.alertId);
      if (r.sid && r.sid.player) this.send(r.sid, { t: 'rob_end', ok: false, msg: `❌ السرقة فشلت: ${why}` });
    }
  };

  // ================= الرسايل =================
  P.handleSystem = async function (s, m) {
    const p = s.player;
    if (!p) return;
    const g = s.account.game, now = Date.now();
    const jailed = g.jailUntil > now, down = !!p.downUntil;
    const t = m.t;

    if (t === 'admin') return this.onAdmin(s, m);
    if (t === 'house_info') return this.onHouseInfo(s, m);
    if (t === 'act_cancel') { p.action = null; return; }
    if (down && t !== 'act_finish') return this.error(s, 'down', 'انت مصاب ومش قادر تعمل حاجة');

    switch (t) {
      // ---------- شراء ----------
      case 'buy': {
        const sh = this.shops.get(m.shop);
        if (!sh) return;
        const def = sh.def;
        if (!localIn(def, p.x, p.z, S.SHOP_T.W / 2 + 1.5, S.SHOP_T.D / 2 + 1.5)) return this.error(s, 'far', 'لازم تكون جوه المحل');
        if (jailed) return this.error(s, 'jail', 'انت في السجن');
        if (sh.rob) return this.error(s, 'rob', 'المحل بيتسرق دلوقتي! 😱');
        const type = def.type;
        if (type === 'weapons') {
          const w = S.WEAPONS[m.item];
          if (!w) return;
          if (g.weapons.includes(m.item)) return this.error(s, 'own', 'معاك السلاح ده بالفعل');
          if (g.money < w.price) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
          this.addMoney(s, -w.price, `🔫 ${w.label}`);
          g.weapons.push(m.item);
          this.sendInv(s);
          return this.toast(s, `اشتريت ${w.label} 🔫 اضغط على زرار السلاح عشان تمسكه`, 'ok');
        }
        if (type === 'clothing') {
          const c = S.CLOTHES[m.item];
          if (!c || c.price === 0) return;
          if (g.clothes.includes(m.item)) return this.error(s, 'own', 'القطعة دي عندك');
          if (g.money < c.price) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
          this.addMoney(s, -c.price, `👕 ${c.label}`);
          g.clothes.push(m.item);
          this.sendInv(s);
          return this.send(s, { t: 'cloth_ok', item: m.item, clothes: g.clothes });
        }
        if (type === 'cardealer' || type === 'motodealer') {
          const vm = S.VEHICLES[m.item];
          if (!vm || vm.type !== (type === 'cardealer' ? 'car' : 'moto')) return;
          if (!S.PALETTES.car.includes(m.color)) return;
          if (g.vehicles.length >= E.MAX_VEHICLES) return this.error(s, 'max', `مينفعش يبقى معاك أكتر من ${E.MAX_VEHICLES} عربيات`);
          if (g.money < vm.price) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
          this.addMoney(s, -vm.price, `${vm.type === 'car' ? '🚗' : '🏍️'} ${vm.label}`);
          const sp = L.dealers[type].spawn;
          const v = this.createVehicle(s, m.item, m.color, { x: sp.x, z: sp.z + (g.vehicles.length % 4) * 7 - 10, ry: sp.ry });
          this.sendInv(s);
          return this.send(s, { t: 'veh_bought', key: v.key, label: vm.label });
        }
        // أكل وشرب
        const f = S.FOOD[m.item];
        if (!f || f.shop !== type) return;
        if (g.money < f.price) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
        if (!f.instant && (g.food[m.item] || 0) >= 20) return this.error(s, 'max', 'شنطتك مليانة من الصنف ده');
        this.addMoney(s, -f.price, `${f.icon} ${f.label}`);
        if (f.instant) { this.applyFood(s, f); this.send(s, { t: 'ate', item: m.item }); }
        else { g.food[m.item] = (g.food[m.item] || 0) + 1; this.sendInv(s); this.toast(s, `${f.icon} ${f.label} اتحط في الشنطة`, 'ok'); }
        return;
      }
      case 'eat': {
        const f = S.FOOD[m.item];
        if (!f || !(g.food[m.item] > 0)) return;
        g.food[m.item]--;
        if (!g.food[m.item]) delete g.food[m.item];
        this.applyFood(s, f);
        this.sendInv(s);
        return this.send(s, { t: 'ate', item: m.item });
      }

      // ---------- السلاح ----------
      case 'equip': {
        const w = m.weapon || null;
        if (w && !g.weapons.includes(w)) return;
        if (w && (jailed || p.vehicle)) return this.error(s, 'equip', 'مينفعش تمسك سلاح دلوقتي');
        p.weapon = w;
        return this.pflags(s);
      }
      case 'fire': return this.onFire(s, m);

      // ---------- السرقة ----------
      case 'rob_start': {
        const sh = this.shops.get(m.shop);
        if (!sh) return;
        if (!p.weapon) return this.error(s, 'rob', 'لازم تمسك سلاح عشان تسرق 🔫');
        if (jailed || p.vehicle) return;
        if (!localIn(sh.def, p.x, p.z, S.SHOP_T.W / 2, S.SHOP_T.D / 2)) return this.error(s, 'rob', 'لازم تكون جوه المحل');
        if (sh.rob) return this.error(s, 'rob', 'المحل بيتسرق بالفعل');
        if (sh.cooldownUntil > now) return this.error(s, 'rob', `المحل لسه متسرق، الخزنة فاضية. استنى ${Math.ceil((sh.cooldownUntil - now) / 60000)} دقيقة`);
        for (const o of this.shops.values()) if (o.rob && o.rob.sid === s) return this.error(s, 'rob', 'انت بتسرق محل تاني دلوقتي');
        const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        const note = Math.floor(Math.random() * S.SHOP_T.notes.length);
        sh.rob = { sid: s, code, note, startedAt: now, noteRead: false, attempts: 0 };
        sh.rob.alertId = this.createAlert('robbery', `🚨 سرقة في ${sh.def.label}`, sh.def.x, sh.def.z);
        this.setWanted(s);
        this.broadcast({ t: 'shop_state', id: sh.def.id, robbing: true });
        return this.send(s, { t: 'rob_info', shop: sh.def.id, note, endsAt: now + E.ROB_TIME_MS });
      }
      case 'rob_note': {
        const sh = this.shops.get(m.shop);
        if (!sh || !sh.rob || sh.rob.sid !== s) return;
        const n = S.SHOP_T.notes[sh.rob.note];
        if (distLocal(sh.def, n[0], n[1], p.x, p.z) > 2.4) return this.error(s, 'far', 'قرّب من الورقة');
        sh.rob.noteRead = true;
        return this.send(s, { t: 'rob_code', shop: sh.def.id, code: sh.rob.code });
      }
      case 'rob_safe': {
        const sh = this.shops.get(m.shop);
        if (!sh || !sh.rob || sh.rob.sid !== s) return;
        if (distLocal(sh.def, S.SHOP_T.safe.x, S.SHOP_T.safe.z, p.x, p.z) > 2.6) return this.error(s, 'far', 'قرّب من الخزنة');
        if (String(m.code) !== sh.rob.code) {
          sh.rob.attempts++;
          if (sh.rob.attempts >= 3) return this.failRobbery(sh, 'الخزنة اتقفلت بعد 3 محاولات غلط');
          return this.error(s, 'code', `الكود غلط ❌ فاضل ${3 - sh.rob.attempts} محاولات`);
        }
        const loot = S.SHOP_TYPES[sh.def.type].loot;
        const alertId = sh.rob.alertId;
        sh.rob = null;
        sh.cooldownUntil = now + E.ROB_COOLDOWN_MS;
        this.endAlert(alertId);
        this.addMoney(s, loot, '💰 فلوس الخزنة');
        this.broadcast({ t: 'shop_state', id: sh.def.id, robbing: false, safeOpen: true });
        this.send(s, { t: 'rob_end', ok: true, msg: `💰 فتحت الخزنة وخدت ${loot.toLocaleString('en')}$! اهرب قبل الشرطة 🏃` });
        this.systemMessage(`🚨 خبر عاجل: ${sh.def.label} اتسرق!`, 'news');
        return;
      }

      // ---------- أكشن بيحتاج وقت (إنعاش، قبض، اقتحام، فتح خزنة البيت) ----------
      case 'act_start': {
        const v = await this.validateAction(s, m);
        if (v.error) return this.error(s, 'act', v.error);
        p.action = { kind: m.kind, target: m.target, minutes: m.minutes, start: now, ms: v.ms };
        return this.send(s, { t: 'act_ok', kind: m.kind, ms: v.ms });
      }
      case 'act_finish': {
        const a = p.action;
        if (!a || a.kind !== m.kind) return;
        if (down && a.kind) { p.action = null; return; }
        if (now - a.start < a.ms - 400) return;
        p.action = null;
        const v = await this.validateAction(s, a);
        if (v.error) return this.error(s, 'act', v.error);
        return this.performAction(s, a);
      }

      // ---------- البيوت ----------
      case 'door': {
        const h = this.houses.get(Number(m.house));
        if (!h) return;
        if (h.ownerId !== s.account.id && !s.isAdmin) return this.error(s, 'door', 'ده مش بيتك 🔒');
        if (distLocal(h.def, 0, S.HOUSE_T.D / 2, p.x, p.z) > 4.5) return;
        h.doorOpen = !h.doorOpen;
        return this.broadcast({ t: 'door', house: h.def.index, open: h.doorOpen });
      }
      case 'furn_buy': {
        const f = S.FURNITURE[m.item];
        if (!f) return;
        if (!this.insideOwnHouse(s)) return this.error(s, 'house', 'لازم تكون جوه بيتك');
        if (g.money < f.price) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
        this.addMoney(s, -f.price, `${f.icon} ${f.label}`);
        g.furnInv[m.item] = (g.furnInv[m.item] || 0) + 1;
        return this.sendInv(s);
      }
      case 'furn_place': {
        const f = S.FURNITURE[m.item];
        if (!f || !(g.furnInv[m.item] > 0)) return;
        if (!this.insideOwnHouse(s)) return this.error(s, 'house', 'لازم تكون جوه بيتك');
        if (g.furniture.length >= E.MAX_FURNITURE) return this.error(s, 'max', 'البيت مليان عفش');
        const B = S.HOUSE_T.bounds;
        const x = clamp(num(m.x, 0), -B.x, B.x), z = clamp(num(m.z, 0), -B.z, B.z), ry = num(m.ry, 0);
        g.furnInv[m.item]--;
        if (!g.furnInv[m.item]) delete g.furnInv[m.item];
        g.furniture.push({ uid: g.nextUid++, item: m.item, x: r2(x), z: r2(z), ry: r2(ry) });
        this.sendInv(s);
        return this.broadcastFurniture(s);
      }
      case 'furn_remove': {
        if (!this.insideOwnHouse(s)) return;
        const i = g.furniture.findIndex(f => f.uid === Number(m.uid));
        if (i < 0) return;
        const f = g.furniture.splice(i, 1)[0];
        g.furnInv[f.item] = (g.furnInv[f.item] || 0) + 1;
        this.sendInv(s);
        return this.broadcastFurniture(s);
      }

      // ---------- العربيات ----------
      case 'veh_enter': {
        const v = this.vehicles.get(m.key);
        if (!v) return;
        if (v.ownerId !== s.account.id && !s.isAdmin) return this.error(s, 'veh', 'دي مش عربيتك 🔑');
        if (v.driver) return this.error(s, 'veh', 'فيه حد سايق');
        if (jailed || p.vehicle) return;
        if (Math.hypot(v.x - p.x, v.z - p.z) > 5) return this.error(s, 'veh', 'قرّب من العربية');
        v.driver = s; p.vehicle = v.key; p.weapon = null;
        p.x = v.x; p.y = v.y; p.z = v.z; p.ry = v.ry; p.lastMoveAt = now;
        this.broadcast({ t: 'veh_driven', key: v.key, driven: true });
        this.send(s, { t: 'veh_entered', key: v.key, model: v.model, color: v.color, fuel: r2(v.fuel), x: v.x, y: v.y, z: v.z, ry: v.ry });
        return this.pflags(s);
      }
      case 'veh_exit': {
        if (!p.vehicle) return;
        return this.exitVehicle(s);
      }
      case 'veh_call': {
        const v = this.vehicles.get(`${s.account.id}:${Number(m.uid)}`);
        if (!v) return;
        if (v.driver) return this.error(s, 'veh', 'العربية دي حد سايقها');
        if (jailed || p.vehicle) return;
        if (now - (s.lastCall || 0) < 20000) return this.error(s, 'veh', 'استنى شوية قبل ما تطلب العربية تاني');
        s.lastCall = now;
        v.x = p.x + Math.cos(p.ry) * 3.2; v.z = p.z - Math.sin(p.ry) * 3.2; v.y = S.groundAt(v.x, v.z); v.ry = p.ry;
        this.broadcast({ t: 'veh_park', v: this.vehPublic(v) });
        return this.toast(s, '🚗 العربية وصلت جنبك', 'ok');
      }
      case 'refuel': {
        let v = p.vehicle ? this.vehicles.get(p.vehicle) : null;
        if (!v) {
          let best = null, bd = 8;
          for (const c of this.vehicles.values()) if (c.ownerId === s.account.id && !c.driver) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
          v = best;
        }
        if (!v) return this.error(s, 'fuel', 'مفيش عربية ليك جنبك');
        const st = L.gas.find(gs => localIn(gs, v.x, v.z, gs.w / 2 + 2, gs.d / 2 + 2));
        if (!st) return this.error(s, 'fuel', 'لازم تكون في البنزينة ⛽');
        const need = Math.ceil(100 - v.fuel);
        if (need <= 0) return this.toast(s, 'التانك مليان ✅');
        const can = Math.min(need, Math.floor(g.money / E.FUEL_PRICE));
        if (can <= 0) return this.error(s, 'money', 'فلوسك مش كفاية 💸');
        this.addMoney(s, -can * E.FUEL_PRICE, '⛽ بنزين');
        v.fuel = Math.min(100, v.fuel + can);
        this.send(s, { t: 'veh_fuel', key: v.key, fuel: r2(v.fuel) });
        return this.toast(s, `⛽ عبّيت بنزين (${Math.round(v.fuel)}%)`, 'ok');
      }
      case 'inv': return this.sendInv(s);
    }
  };

  P.applyFood = function (s, f) {
    const g = s.account.game;
    if (f.hunger) g.hunger = Math.min(100, g.hunger + f.hunger);
    if (f.thirst) g.thirst = Math.min(100, g.thirst + f.thirst);
    if (f.hp) g.hp = Math.min(100, g.hp + f.hp);
    this.sendStats(s);
  };

  P.insideOwnHouse = function (s) {
    const idx = s.account.houseIndex;
    if (idx === null || idx === undefined) return false;
    const h = this.houses.get(idx);
    return h && localIn(h.def, s.player.x, s.player.z, S.HOUSE_T.W / 2 + 0.3, S.HOUSE_T.D / 2 + 0.3);
  };
  P.broadcastFurniture = function (s) {
    const idx = s.account.houseIndex;
    const h = this.houses.get(idx);
    if (h) h.furniture = s.account.game.furniture;
    this.broadcast({ t: 'house_info', house: idx, owner: s.account.character.name, furniture: s.account.game.furniture, open: h ? h.doorOpen : false });
  };
  P.onHouseInfo = async function (s, m) {
    const h = this.houses.get(Number(m.house));
    if (!h || !h.ownerId) return;
    let furniture = h.furniture;
    const live = this.byAccount.get(h.ownerId);
    if (live) furniture = live.account.game.furniture;
    else if (!furniture) {
      const acc = await this.store.getAccountById(h.ownerId);
      furniture = acc ? normGame(acc.game).furniture : [];
      h.furniture = furniture;
    }
    this.send(s, { t: 'house_info', house: h.def.index, owner: h.ownerName, furniture, open: h.doorOpen });
  };
  P.onHouseAssigned = function (s, idx) {
    const h = this.houses.get(idx);
    if (!h) return;
    h.ownerId = s.account.id; h.ownerName = s.account.character ? s.account.character.name : '';
    this.broadcast({ t: 'house_owner', index: idx, owner: h.ownerName });
    this.send(s, { t: 'house_assigned', index: idx });
  };
  P.onHouseRenamed = function (s) {
    const h = this.houses.get(s.account.houseIndex);
    if (!h) return;
    h.ownerName = s.account.character.name;
    this.broadcast({ t: 'house_owner', index: h.def.index, owner: h.ownerName });
  };

  // ================= ضرب النار =================
  P.onFire = function (s, m) {
    const p = s.player, g = s.account.game, now = Date.now();
    const w = p.weapon && S.WEAPONS[p.weapon];
    if (!w || !g.weapons.includes(p.weapon) || p.vehicle || g.jailUntil > now) return;
    if (now - p.lastFire < w.rate * 1000 * 0.75) return;
    p.lastFire = now;
    const ax = num(m.x, p.x), ay = num(m.y, p.y), az = num(m.z, p.z);
    const fx = { t: 'fire', id: p.id, w: p.weapon, x: r2(ax), y: r2(ay), z: r2(az) };
    const data = JSON.stringify(fx);
    for (const o of this.sessions) if (o.player && o !== s && o.ws.readyState === 1 && this.visibleTo(o, s) && Math.hypot(o.player.x - p.x, o.player.z - p.z) < 180) o.ws.send(data);
    const target = this.byPlayerId.get(Number(m.target));
    if (!target || target === s || !target.player) return;
    const tp = target.player;
    if (tp.downUntil || tp.god || !this.visibleTo(s, target) || target.account.game.jailUntil > now) return;
    if (Math.hypot(tp.x - p.x, tp.z - p.z) > w.range + 3) return;
    const tg = target.account.game;
    tg.hp = Math.max(0, tg.hp - w.dmg);
    this.send(s, { t: 'hit', id: tp.id });
    this.send(target, { t: 'hurt', from: p.id });
    const legit = (s.account.character.role === 'police' && tg.wantedUntil > now);
    if (!legit) this.setWanted(s);
    if (tg.hp <= 0) this.setDown(target, `ضرب نار من ${s.account.character.name}`);
    else this.sendStats(target);
  };

  // ================= الأكشن اللي بياخد وقت =================
  P.validateAction = async function (s, a) {
    const p = s.player, g = s.account.game, now = Date.now();
    const role = s.account.character.role;
    if (g.jailUntil > now) return { error: 'انت في السجن' };
    if (p.vehicle) return { error: 'انزل من العربية الأول' };
    if (a.kind === 'revive') {
      if (role !== 'doctor' && !s.isAdmin) return { error: 'لازم تكون مسعف عشان تنعش حد' };
      const t = this.byPlayerId.get(Number(a.target));
      if (!t || !t.player || !t.player.downUntil) return { error: 'الشخص ده مش مصاب' };
      if (Math.hypot(t.player.x - p.x, t.player.z - p.z) > 3.5) return { error: 'قرّب من المصاب' };
      return { ms: 5000, t };
    }
    if (a.kind === 'arrest') {
      if (role !== 'police' && !s.isAdmin) return { error: 'لازم تكون شرطي عشان تقبض على حد' };
      const t = this.byPlayerId.get(Number(a.target));
      if (!t || !t.player || t === s) return { error: 'مفيش حد هنا' };
      if (t.isAdmin && !s.isAdmin) return { error: 'مينفعش تقبض على الأدمن 👑' };
      if (t.account.game.jailUntil > now) return { error: 'الشخص ده في السجن بالفعل' };
      if (!(t.account.game.wantedUntil > now) && !s.isAdmin) return { error: 'الشخص ده مش مطلوب' };
      if (Math.hypot(t.player.x - p.x, t.player.z - p.z) > 3.5) return { error: 'قرّب منه أكتر' };
      return { ms: 2000, t };
    }
    if (a.kind === 'breakin') {
      const h = this.houses.get(Number(a.target));
      if (!h || !h.ownerId) return { error: 'البيت ده فاضي' };
      if (h.ownerId === s.account.id) return { error: 'ده بيتك! افتحه عادي' };
      if (!p.weapon) return { error: 'لازم تمسك سلاح عشان تقتحم 🔫' };
      if (h.robCooldownUntil > now) return { error: 'البيت ده لسه متسرق من شوية' };
      if (h.brokenBy) return { error: 'البيت ده مفتوح بالفعل' };
      if (distLocal(h.def, 0, S.HOUSE_T.D / 2, p.x, p.z) > 4) return { error: 'قرّب من الباب' };
      return { ms: 4000, h };
    }
    if (a.kind === 'housesafe') {
      const h = this.houses.get(Number(a.target));
      if (!h || h.brokenBy !== s.account.id || h.brokenUntil < now) return { error: 'لازم تقتحم البيت الأول' };
      if (distLocal(h.def, S.HOUSE_T.safe.x, S.HOUSE_T.safe.z, p.x, p.z) > 2.6) return { error: 'قرّب من الخزنة' };
      return { ms: 8000, h };
    }
    return { error: 'أكشن غلط' };
  };

  P.performAction = async function (s, a) {
    const v = await this.validateAction(s, a);
    if (v.error) return this.error(s, 'act', v.error);
    const now = Date.now();
    if (a.kind === 'revive') {
      const t = v.t, tg = t.account.game;
      t.player.downUntil = 0; tg.hp = 40; t.player.anim = 'idle';
      const fee = Math.min(E.REVIVE_FEE, tg.money);
      this.addMoney(t, -fee, '🚑 الإنعاش');
      if (t !== s) this.addMoney(s, fee, '🚑 أجرة الإنعاش');
      this.pflags(t); this.sendStats(t);
      this.send(t, { t: 'revived', by: s.account.character.name });
      return this.toast(s, `✅ أنعشت ${t.account.character.name}`, 'ok');
    }
    if (a.kind === 'arrest') {
      const mins = clamp(Math.round(num(a.minutes, 5)), E.JAIL_MIN, E.JAIL_MAX);
      this.jail(v.t, mins, s.account.character.name);
      if (!s.isAdmin) this.addMoney(s, E.ARREST_REWARD, '👮 مكافأة القبض');
      return;
    }
    if (a.kind === 'breakin') {
      const h = v.h;
      h.doorOpen = true; h.brokenBy = s.account.id; h.brokenUntil = now + 3 * 60 * 1000;
      this.broadcast({ t: 'door', house: h.def.index, open: true });
      this.setWanted(s);
      h.alertId = this.createAlert('house', `🏠 اقتحام بيت ${h.ownerName || ''} (رقم ${h.def.index + 1})`, h.def.x, h.def.z);
      const owner = this.byAccount.get(h.ownerId);
      if (owner) this.send(owner, { t: 'toast', msg: '🚨 حد اقتحم بيتك دلوقتي!', kind: 'err' });
      return this.toast(s, '🚪 الباب اتفتح! روح للخزنة بسرعة', 'ok');
    }
    if (a.kind === 'housesafe') {
      const h = v.h;
      let amount = 0;
      const owner = this.byAccount.get(h.ownerId);
      if (owner) {
        amount = Math.min(E.HOUSE_LOOT, owner.account.game.money);
        this.addMoney(owner, -amount, '🏠 بيتك اتسرق');
      } else {
        const acc = await this.store.getAccountById(h.ownerId);
        if (acc) {
          const og = normGame(acc.game);
          amount = Math.min(E.HOUSE_LOOT, og.money);
          og.money -= amount;
          await this.store.updateGame(acc.id, og);
        }
      }
      h.robCooldownUntil = now + E.HOUSE_ROB_COOLDOWN_MS;
      h.brokenUntil = now + 20000;
      if (h.alertId) { this.endAlert(h.alertId); h.alertId = null; }
      this.addMoney(s, amount, '💰 خزنة البيت');
      return this.toast(s, amount > 0 ? `💰 سرقت ${amount}$ من البيت` : 'الخزنة كانت فاضية 😅', amount > 0 ? 'ok' : 'err');
    }
  };

  P.jail = function (t, mins, by) {
    const g = t.account.game, p = t.player;
    g.jailUntil = Date.now() + mins * 60000;
    g.wantedUntil = 0; t.wantedFlag = false;
    g.weapons = []; p.weapon = null;
    if (p.vehicle) this.exitVehicle(t);
    if (p.downUntil) { p.downUntil = 0; g.hp = 50; }
    for (const sh of this.shops.values()) if (sh.rob && sh.rob.sid === t) this.failRobbery(sh, 'اللص اتقبض عليه');
    const j = this.jailSpot();
    this.teleport(t, j.x, j.z);
    this.pflags(t); this.sendInv(t); this.sendStats(t);
    this.send(t, { t: 'jailed', until: g.jailUntil, by });
    this.systemMessage(`👮 ${t.account.character.name} اتقبض عليه واتسجن ${mins} دقايق`, 'news');
  };

  // ================= الأدمن =================
  P.onAdmin = async function (s, m) {
    if (!s.isAdmin) return this.error(s, 'admin', 'مش مسموح');
    const p = s.player;
    const target = m.target ? this.byPlayerId.get(Number(m.target)) : null;
    const need = () => { if (!target || !target.player) { this.error(s, 'admin', 'اختار لاعب'); return false; } return true; };
    const tname = target && target.account.character ? target.account.character.name : '';
    switch (m.cmd) {
      case 'invis': {
        p.invis = !p.invis;
        for (const o of this.sessions) {
          if (!o.player || o === s || o.isAdmin) continue;
          if (p.invis) this.send(o, { t: 'player_leave', id: p.id, online: this.onlineCount() });
          else this.send(o, { t: 'player_join', p: this.playerSnapshot(s), online: this.onlineCount() });
        }
        this.pflags(s);
        return this.toast(s, p.invis ? '👻 انت مخفي دلوقتي' : '👁️ انت ظاهر دلوقتي', 'ok');
      }
      case 'god': p.god = !p.god; this.send(s, { t: 'admin_state', god: p.god }); return this.toast(s, p.god ? '🛡️ وضع الخلود شغال' : 'وضع الخلود اتقفل', 'ok');
      case 'tp': if (!need()) return; return this.teleport(s, target.player.x + 1.5, target.player.z + 1.5);
      case 'bring': if (!need()) return; this.teleport(target, p.x + 1.5, p.z + 1.5); return this.toast(target, '👑 الأدمن جابك عنده');
      case 'tpxy': {
        const x = clamp(num(m.x, 0), -590, 590), z = clamp(num(m.z, 0), -590, 590);
        return this.teleport(s, x, z);
      }
      case 'money': {
        if (!need()) return;
        const amt = clamp(Math.round(num(m.amount, 0)), -10000000, 10000000);
        this.addMoney(target, amt, '👑 من الأدمن');
        return this.toast(s, `✅ ${amt}$ لـ ${tname}`, 'ok');
      }
      case 'heal': {
        if (!need()) return;
        const tg = target.account.game;
        target.player.downUntil = 0; tg.hp = 100; tg.hunger = 100; tg.thirst = 100;
        this.pflags(target); this.sendStats(target);
        this.send(target, { t: 'revived', by: 'الأدمن' });
        return this.toast(s, `✅ عالجت ${tname}`, 'ok');
      }
      case 'jail': if (!need()) return; return this.jail(target, clamp(Math.round(num(m.minutes, 5)), 1, 120), 'الأدمن');
      case 'unjail': {
        if (!need()) return;
        target.account.game.jailUntil = Date.now() - 1;
        return this.toast(s, `✅ ${tname} هيخرج من السجن`, 'ok');
      }
      case 'clearwanted': if (!need()) return; target.account.game.wantedUntil = 0; target.wantedFlag = false; return this.pflags(target);
      case 'kick': {
        if (!need() || target.isAdmin) return;
        this.send(target, { t: 'kicked', msg: 'الأدمن طردك من السيرفر' });
        this.removePlayer(target); target.ws.close();
        return this.toast(s, `✅ طردت ${tname}`, 'ok');
      }
      case 'ban': {
        if (!need() || target.isAdmin) return;
        target.account.game.banned = true;
        await this.store.updateGame(target.account.id, target.account.game);
        if (target.tokenHash) await this.store.deleteSessionsForAccount(target.account.id);
        this.send(target, { t: 'kicked', msg: 'الحساب ده اتبند 🚫' });
        this.removePlayer(target); target.ws.close();
        return this.toast(s, `🚫 بندت ${tname}`, 'ok');
      }
      case 'unban': {
        const acc = typeof m.name === 'string' && m.name.length <= 32 ? await this.store.getAccountByUsername(m.name.trim()) : null;
        if (!acc) return this.error(s, 'admin', 'اليوزر مش موجود');
        const og = normGame(acc.game); og.banned = false;
        await this.store.updateGame(acc.id, og);
        return this.toast(s, `✅ اتشال البان عن ${acc.username}`, 'ok');
      }
      case 'announce': {
        const text = typeof m.text === 'string' ? m.text.replace(/[\u0000-\u001F]/g, '').trim().slice(0, 200) : '';
        if (!text) return;
        this.broadcast({ t: 'announce', text });
        return this.systemMessage(`📢 الأدمن: ${text}`, 'news');
      }
      case 'givecar': {
        const vm = S.VEHICLES[m.model];
        if (!vm) return;
        if (s.account.game.vehicles.length >= E.MAX_VEHICLES) return this.error(s, 'max', 'عندك عربيات كتير');
        const color = S.PALETTES.car.includes(m.color) ? m.color : S.PALETTES.car[2];
        this.createVehicle(s, m.model, color, { x: p.x + Math.cos(p.ry) * 3.5, z: p.z - Math.sin(p.ry) * 3.5, ry: p.ry });
        return this.sendInv(s);
      }
      case 'giveweapon': {
        const t = target || s;
        if (!S.WEAPONS[m.weapon]) return;
        if (!t.account.game.weapons.includes(m.weapon)) t.account.game.weapons.push(m.weapon);
        this.sendInv(t);
        return this.toast(s, '✅ اتدى السلاح', 'ok');
      }
      case 'setrole': {
        if (!need() || !S.OPTIONS.role.some(r => r.id === m.role)) return;
        target.account.character = Object.assign({}, target.account.character, { role: m.role });
        await this.store.updateCharacter(target.account.id, target.account.character, target.account.charNameLower);
        target.player.character = target.account.character;
        this.broadcastAbout(target, { t: 'player_update', id: target.player.id, character: target.account.character }, target);
        this.send(target, { t: 'character_ok', account: this.publicAccount(target), silent: true });
        return this.toast(s, `✅ ${tname} بقى ${S.OPTIONS.role.find(r => r.id === m.role).label}`, 'ok');
      }
    }
  };
}

module.exports = { installSystems, normGame };
