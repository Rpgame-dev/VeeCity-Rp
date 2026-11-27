'use strict';
// منطق اللعبة الأونلاين: الحسابات، العالم، الشات، الليفل
const S = require('../client/js/shared.js');
const sec = require('./security.js');

const SESSION_DAYS = 30;
const TICK_MS = 100;            // 10 تحديثات في الثانية
const SAVE_EVERY_MS = 30 * 1000;
const CRYSTAL_COUNT = 45;
const CRYSTAL_XP = 25;
const ANIMS = new Set(['idle', 'walk', 'run', 'jump', 'swim', 'wave', 'dance', 'sit', 'clap', 'cheer', 'think']);

class Game {
  constructor(store) {
    this.store = store;
    this.sessions = new Set();
    this.byAccount = new Map();       // accountId -> session
    this.nextPlayerId = 1;
    this.crystals = new Map();
    this.nextCrystalId = 1;
    this.globalHistory = [];
    this.startedAt = Date.now();

    // حماية من التخمين
    this.loginFailUser = new sec.RateLimiter(6, 15 * 60 * 1000);
    this.loginFailIp = new sec.RateLimiter(30, 15 * 60 * 1000);
    this.resetFailUser = new sec.RateLimiter(5, 60 * 60 * 1000);
    this.resetFailIp = new sec.RateLimiter(20, 60 * 60 * 1000);
    this.registerIp = new sec.RateLimiter(20, 60 * 60 * 1000);

    for (let i = 0; i < CRYSTAL_COUNT; i++) this.spawnCrystal(false);
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    this.saveTimer = setInterval(() => this.saveAll(), SAVE_EVERY_MS);
    this.xpTimer = setInterval(() => this.playtimeXp(), 60 * 1000);
  }

  // ================= اتصال جديد =================
  onConnection(ws, ip) {
    const s = { ws, ip, account: null, tokenHash: null, player: null, lastChat: 0, lastEmote: 0, lastChatXp: 0, busy: false, alive: true };
    this.sessions.add(s);
    ws.on('pong', () => { s.alive = true; });
    ws.on('message', (raw) => this.onMessage(s, raw));
    ws.on('close', () => this.onClose(s));
    ws.on('error', () => {});
  }

  send(s, msg) {
    if (s.ws.readyState === 1) s.ws.send(JSON.stringify(msg));
  }
  error(s, code, msg, extra) { this.send(s, Object.assign({ t: 'error', code, msg }, extra || {})); }

  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    for (const s of this.sessions) if (s.player && s !== except && s.ws.readyState === 1) s.ws.send(data);
  }

  async onMessage(s, raw) {
    let m;
    try { m = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    try {
      // رسايل الحركة كتير جدًا فبنعالجها على طول
      if (m.t === 'move') return this.onMove(s, m);
      if (m.t === 'ping') return this.send(s, { t: 'pong', c: m.c, now: Date.now() });

      // العمليات اللي فيها تشفير بنمنع تكرارها في نفس الوقت
      const authOps = { register: 1, login: 1, resume: 1, reset: 1 };
      if (authOps[m.t]) {
        if (s.busy) return;
        s.busy = true;
        try {
          if (m.t === 'register') await this.onRegister(s, m);
          else if (m.t === 'login') await this.onLogin(s, m);
          else if (m.t === 'resume') await this.onResume(s, m);
          else if (m.t === 'reset') await this.onReset(s, m);
        } finally { s.busy = false; }
        return;
      }
      if (!s.account) return this.error(s, 'auth', 'لازم تسجل دخول الأول');
      switch (m.t) {
        case 'logout': return this.onLogout(s);
        case 'saveCharacter': return await this.onSaveCharacter(s, m);
        case 'join': return this.onJoin(s);
        case 'chat': return this.onChat(s, m);
        case 'emote': return this.onEmote(s, m);
        case 'collect': return this.onCollect(s, m);
      }
    } catch (e) {
      console.error('message error', m && m.t, e);
      this.error(s, 'server', 'حصلت مشكلة في السيرفر، جرب تاني');
    }
  }

  // ================= الحسابات =================
  async startSession(s, account) {
    const token = sec.newToken();
    s.tokenHash = sec.sha256(token);
    await this.store.createSession(s.tokenHash, account.id, Date.now() + SESSION_DAYS * 864e5);
    s.account = account;
    this.send(s, { t: 'auth_ok', token, account: this.publicAccount(account) });
  }

  publicAccount(a) {
    const li = S.levelInfo(a.xp);
    return { username: a.username, character: a.character, xp: a.xp, level: li.level, xpInLevel: li.xpInLevel, xpNeeded: li.xpNeeded };
  }

  async onRegister(s, m) {
    const { username, password, recovery } = m;
    if (!sec.validUsername(username)) return this.error(s, 'username', 'اليوزر لازم يكون من 3 لـ 16 حرف إنجليزي أو أرقام أو _');
    if (!sec.validPassword(password)) return this.error(s, 'password', 'الباسورد لازم يكون 6 حروف على الأقل');
    if (!sec.validRecovery(recovery)) return this.error(s, 'recovery', 'كود الاسترجاع لازم يكون 6 أرقام بالظبط');
    if (/^(\d)\1{5}$/.test(recovery) || recovery === '123456' || recovery === '654321')
      return this.error(s, 'recovery', 'كود الاسترجاع سهل أوي، اختار كود أصعب');
    if (password.toLowerCase().includes(username.toLowerCase())) return this.error(s, 'password', 'الباسورد مينفعش يكون فيه اليوزر');
    if (this.registerIp.isBlocked(s.ip)) return this.error(s, 'rate', 'عملت حسابات كتير، استنى شوية');
    this.registerIp.hit(s.ip);

    const [passHash, recoveryHash] = await Promise.all([sec.hashSecret(password), sec.hashSecret(recovery)]);
    const account = await this.store.createAccount({ username, passHash, recoveryHash });
    if (!account) return this.error(s, 'username', 'اليوزر ده متاخد، اختار يوزر تاني');
    await this.startSession(s, account);
  }

  async onLogin(s, m) {
    const { username, password } = m;
    if (typeof username !== 'string' || typeof password !== 'string' || username.length > 32 || password.length > 64)
      return this.error(s, 'login', 'اليوزر أو الباسورد غلط');
    const key = username.toLowerCase();
    if (this.loginFailUser.isBlocked(key) || this.loginFailIp.isBlocked(s.ip)) {
      const sec2 = Math.max(this.loginFailUser.retryAfterSec(key), this.loginFailIp.retryAfterSec(s.ip));
      return this.error(s, 'rate', `محاولات غلط كتير. جرب تاني بعد ${Math.ceil(sec2 / 60)} دقيقة`);
    }
    const account = sec.validUsername(username) ? await this.store.getAccountByUsername(username) : null;
    const ok = account ? await sec.verifySecret(password, account.passHash) : (await sec.verifySecret(password, await sec.dummyHash()), false);
    if (!ok) {
      this.loginFailUser.hit(key); this.loginFailIp.hit(s.ip);
      return this.error(s, 'login', 'اليوزر أو الباسورد غلط');
    }
    this.loginFailUser.reset(key);
    await this.startSession(s, account);
  }

  async onResume(s, m) {
    if (typeof m.token !== 'string' || !/^[0-9a-f]{64}$/.test(m.token)) return this.error(s, 'resume', 'الجلسة انتهت');
    const h = sec.sha256(m.token);
    const sess = await this.store.getSession(h);
    if (!sess || sess.expiresAt < Date.now()) {
      if (sess) await this.store.deleteSession(h);
      return this.error(s, 'resume', 'الجلسة انتهت، سجل دخول تاني');
    }
    const account = await this.store.getAccountById(sess.accountId);
    if (!account) return this.error(s, 'resume', 'الجلسة انتهت');
    s.tokenHash = h;
    s.account = account;
    this.send(s, { t: 'auth_ok', token: m.token, account: this.publicAccount(account) });
  }

  async onReset(s, m) {
    const { username, recovery, newPassword } = m;
    if (typeof username !== 'string' || username.length > 32) return this.error(s, 'reset', 'البيانات غلط');
    const key = username.toLowerCase();
    if (this.resetFailUser.isBlocked(key) || this.resetFailIp.isBlocked(s.ip)) {
      const sec2 = Math.max(this.resetFailUser.retryAfterSec(key), this.resetFailIp.retryAfterSec(s.ip));
      return this.error(s, 'rate', `محاولات غلط كتير. جرب تاني بعد ${Math.ceil(sec2 / 60)} دقيقة`);
    }
    if (!sec.validPassword(newPassword)) return this.error(s, 'password', 'الباسورد الجديد لازم يكون 6 حروف على الأقل');
    const account = sec.validUsername(username) ? await this.store.getAccountByUsername(username) : null;
    const ok = account && sec.validRecovery(recovery)
      ? await sec.verifySecret(recovery, account.recoveryHash)
      : (await sec.verifySecret('000000', await sec.dummyHash()), false);
    if (!ok) {
      this.resetFailUser.hit(key); this.resetFailIp.hit(s.ip);
      return this.error(s, 'reset', 'اليوزر أو كود الاسترجاع غلط');
    }
    this.resetFailUser.reset(key);
    this.loginFailUser.reset(key);
    await this.store.updatePassword(account.id, await sec.hashSecret(newPassword));
    // نطلع الحساب من كل الأجهزة بعد تغيير الباسورد
    await this.store.deleteSessionsForAccount(account.id);
    const online = this.byAccount.get(account.id);
    if (online && online !== s) { this.send(online, { t: 'kicked', msg: 'الباسورد اتغير، سجل دخول تاني' }); online.ws.close(); }
    this.send(s, { t: 'reset_ok' });
  }

  async onLogout(s) {
    if (s.tokenHash) await this.store.deleteSession(s.tokenHash);
    this.send(s, { t: 'logged_out' });
    s.ws.close();
  }

  // ================= الشخصية =================
  async onSaveCharacter(s, m) {
    const r = S.sanitizeCharacter(m.character);
    if (r.error) return this.error(s, 'character', r.error);
    const nameLower = r.character.name.toLowerCase();
    if (await this.store.isCharNameTaken(nameLower, s.account.id)) return this.error(s, 'character', 'اسم الشخصية ده متاخد، اختار اسم تاني');
    const ok = await this.store.updateCharacter(s.account.id, r.character, nameLower);
    if (!ok) return this.error(s, 'character', 'اسم الشخصية ده متاخد، اختار اسم تاني');
    s.account.character = r.character;
    s.account.charNameLower = nameLower;
    this.send(s, { t: 'character_ok', account: this.publicAccount(s.account) });
    if (s.player) {
      s.player.character = r.character;
      this.broadcast({ t: 'player_update', id: s.player.id, character: r.character }, s);
    }
  }

  // ================= دخول العالم =================
  onJoin(s) {
    if (!s.account.character) return this.error(s, 'character', 'اعمل شخصيتك الأول');
    if (s.player) return;
    const old = this.byAccount.get(s.account.id);
    if (old && old !== s) {
      this.send(old, { t: 'kicked', msg: 'حسابك اتفتح من جهاز تاني' });
      this.removePlayer(old);
      old.ws.close();
    }
    this.byAccount.set(s.account.id, s);

    let pos = s.account.pos;
    if (!pos || !isFinite(pos.x) || !isFinite(pos.z) || Math.abs(pos.x) > S.WORLD.HALF_SIZE || Math.abs(pos.z) > S.WORLD.HALF_SIZE) {
      pos = { x: S.WORLD.SPAWN.x + (Math.random() - 0.5) * 6, z: S.WORLD.SPAWN.z + (Math.random() - 0.5) * 6 };
    }
    const y = Math.max(S.heightAt(pos.x, pos.z), S.WORLD.WATER_LEVEL - 1.1);
    s.player = {
      id: this.nextPlayerId++, x: pos.x, y, z: pos.z, ry: pos.ry || 0, anim: 'idle',
      character: s.account.character, lastMoveAt: Date.now(), movedRecently: false, distAcc: 0, dirty: false,
    };
    this.send(s, {
      t: 'welcome',
      you: this.playerSnapshot(s),
      players: [...this.sessions].filter(o => o.player && o !== s).map(o => this.playerSnapshot(o)),
      crystals: [...this.crystals.values()],
      history: this.globalHistory,
      serverNow: Date.now(),
      worldStart: this.startedAt,
      online: this.onlineCount(),
    });
    this.broadcast({ t: 'player_join', p: this.playerSnapshot(s), online: this.onlineCount() }, s);
    this.systemMessage(`${s.account.character.name} دخل العالم 🌍`);
  }

  playerSnapshot(s) {
    const p = s.player;
    const li = S.levelInfo(s.account.xp);
    return { id: p.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), ry: r2(p.ry), anim: p.anim, character: p.character, level: li.level };
  }

  onlineCount() { let n = 0; for (const s of this.sessions) if (s.player) n++; return n; }

  onMove(s, m) {
    const p = s.player;
    if (!p) return;
    const x = Number(m.x), y = Number(m.y), z = Number(m.z), ry = Number(m.ry);
    if (![x, y, z, ry].every(Number.isFinite)) return;
    const now = Date.now();
    const dt = Math.min(2, Math.max(0.05, (now - p.lastMoveAt) / 1000));
    const dist = Math.hypot(x - p.x, z - p.z);
    const H = S.WORLD.HALF_SIZE;
    const ground = S.heightAt(x, z);
    const badBounds = Math.abs(x) > H || Math.abs(z) > H;
    const badSpeed = dist > S.WORLD.RUN_SPEED * 1.6 * dt + 1.5;   // منع التيليبورت والسرعة الزيادة
    const badY = y < Math.min(ground, S.WORLD.WATER_LEVEL - 1.5) - 1.5 || y > Math.max(ground, 0) + 10;
    if (badBounds || badSpeed || badY) {
      p.lastMoveAt = now;
      return this.send(s, { t: 'correct', x: p.x, y: p.y, z: p.z });
    }
    if (dist > 0.05) { p.movedRecently = true; p.distAcc += dist; }
    p.x = x; p.y = y; p.z = z; p.ry = ry; p.lastMoveAt = now;
    p.anim = ANIMS.has(m.anim) ? m.anim : 'idle';
    p.dirty = true;
    // XP على الاستكشاف: كل 150 متر = 4 XP
    if (p.distAcc >= 150) { p.distAcc -= 150; this.addXp(s, 4, 'explore'); }
  }

  // ================= الشات =================
  onChat(s, m) {
    if (!s.player) return;
    const now = Date.now();
    if (now - s.lastChat < 700) return this.error(s, 'chat', 'براحة شوية على الشات 😅');
    s.lastChat = now;
    let text = typeof m.text === 'string' ? m.text : '';
    text = text.replace(/[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '').trim().slice(0, 200);
    if (!text) return;
    const channel = m.channel === 'global' ? 'global' : 'local';
    let kind = 'say';
    if (text.startsWith('/me ')) { kind = 'action'; text = text.slice(4).trim(); if (!text) return; }
    const li = S.levelInfo(s.account.xp);
    const msg = { t: 'chat', id: s.player.id, name: s.account.character.name, role: s.account.character.role, level: li.level, text, channel, kind, at: now };
    if (channel === 'global') {
      this.globalHistory.push(msg);
      if (this.globalHistory.length > 30) this.globalHistory.shift();
      this.broadcast(msg);
    } else {
      const R = S.WORLD.LOCAL_CHAT_RADIUS;
      const data = JSON.stringify(msg);
      for (const o of this.sessions) {
        if (o.player && Math.hypot(o.player.x - s.player.x, o.player.z - s.player.z) <= R && o.ws.readyState === 1) o.ws.send(data);
      }
    }
    if (now - s.lastChatXp > 20000) { s.lastChatXp = now; this.addXp(s, 2, 'chat'); }
  }

  systemMessage(text) {
    const msg = { t: 'chat', id: 0, name: 'النظام', level: 0, text, channel: 'global', kind: 'system', at: Date.now() };
    this.globalHistory.push(msg);
    if (this.globalHistory.length > 30) this.globalHistory.shift();
    this.broadcast(msg);
  }

  onEmote(s, m) {
    if (!s.player) return;
    const now = Date.now();
    if (now - s.lastEmote < 1000) return;
    if (!S.EMOTES.some(e => e.id === m.name)) return;
    s.lastEmote = now;
    s.player.anim = m.name;
    this.broadcast({ t: 'emote', id: s.player.id, name: m.name }, s);
  }

  // ================= الكريستالات والـ XP =================
  spawnCrystal(announce) {
    let x = 0, z = 0, y = 0;
    for (let tries = 0; tries < 50; tries++) {
      const a = Math.random() * Math.PI * 2, r = 20 + Math.sqrt(Math.random()) * 150;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
      y = S.heightAt(x, z);
      if (y > 0.6 && y < 30) break;
    }
    const c = { id: this.nextCrystalId++, x: r2(x), y: r2(y + 1.2), z: r2(z) };
    this.crystals.set(c.id, c);
    if (announce) this.broadcast({ t: 'crystal_spawn', c });
    return c;
  }

  onCollect(s, m) {
    if (!s.player) return;
    const c = this.crystals.get(Number(m.id));
    if (!c) return;
    if (Math.hypot(c.x - s.player.x, c.z - s.player.z) > 4) return;
    this.crystals.delete(c.id);
    this.broadcast({ t: 'crystal_taken', id: c.id, by: s.player.id });
    this.addXp(s, CRYSTAL_XP, 'crystal');
    setTimeout(() => this.spawnCrystal(true), 30000 + Math.random() * 30000).unref();
  }

  addXp(s, amount, reason) {
    const before = S.levelInfo(s.account.xp).level;
    s.account.xp += amount;
    const li = S.levelInfo(s.account.xp);
    s.xpDirty = true;
    this.send(s, { t: 'xp', gained: amount, reason, xp: s.account.xp, level: li.level, xpInLevel: li.xpInLevel, xpNeeded: li.xpNeeded });
    if (li.level > before && s.player) {
      this.broadcast({ t: 'player_level', id: s.player.id, level: li.level }); // بتوصل للاعب نفسه كمان
      this.systemMessage(`🎉 ${s.account.character.name} وصل ليفل ${li.level}!`);
    }
  }

  playtimeXp() {
    for (const s of this.sessions) {
      if (s.player && s.player.movedRecently) { s.player.movedRecently = false; this.addXp(s, 3, 'time'); }
    }
  }

  // ================= التحديث الدوري =================
  tick() {
    const list = [];
    for (const s of this.sessions) {
      if (s.player && s.player.dirty) {
        const p = s.player;
        list.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.ry), p.anim]);
        p.dirty = false;
      }
    }
    if (list.length) this.broadcast({ t: 'state', p: list });
  }

  heartbeat() {
    for (const s of this.sessions) {
      if (!s.alive) { s.ws.terminate(); continue; }
      s.alive = false;
      try { s.ws.ping(); } catch (e) {}
    }
  }

  async saveSession(s) {
    if (!s.account || !s.player) return;
    const p = s.player;
    await this.store.updateProgress(s.account.id, s.account.xp, { x: r2(p.x), z: r2(p.z), ry: r2(p.ry) });
  }

  async saveAll() {
    for (const s of this.sessions) {
      try { await this.saveSession(s); } catch (e) { console.error('save error', e.message); }
    }
  }

  removePlayer(s) {
    if (!s.player) return;
    const id = s.player.id, name = s.account.character.name;
    this.saveSession(s).catch(e => console.error('save error', e.message));
    s.player = null;
    if (this.byAccount.get(s.account.id) === s) this.byAccount.delete(s.account.id);
    this.broadcast({ t: 'player_leave', id, online: this.onlineCount() });
    this.systemMessage(`${name} خرج من العالم`);
  }

  onClose(s) {
    this.removePlayer(s);
    this.sessions.delete(s);
  }

  async shutdown() {
    clearInterval(this.tickTimer); clearInterval(this.saveTimer); clearInterval(this.xpTimer);
    await this.saveAll();
  }
}

function r2(n) { return Math.round(n * 100) / 100; }

module.exports = { Game };
