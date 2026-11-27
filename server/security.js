'use strict';
// تشفير الباسوردات وأكواد الاسترجاع باستخدام scrypt (مدمج في Node، مفيش مكتبات خارجية)
const crypto = require('crypto');

const SCRYPT_N = 16384;
const SCRYPT_r = 8;
const SCRYPT_p = 1;
const KEY_LEN = 64;
// "pepper" سر إضافي من متغيرات البيئة: لو حد سرق قاعدة البيانات لوحدها مش هيقدر يكسر الهاشات
const PEPPER = process.env.SECRET_PEPPER || '';

function scryptAsync(secret, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret + PEPPER, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_r, p: SCRYPT_p, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)));
  });
}

// الصيغة المخزنة: scrypt$N$r$p$salt$hash
async function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(String(secret), salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_r}$${SCRYPT_p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifySecret(secret, stored) {
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    const key = await new Promise((resolve, reject) => {
      crypto.scrypt(String(secret) + PEPPER, salt, expected.length,
        { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), maxmem: 64 * 1024 * 1024 },
        (err, k) => (err ? reject(err) : resolve(k)));
    });
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch (e) {
    return false;
  }
}

// هاش ثابت بنستخدمه لما اليوزر مش موجود عشان وقت الرد يبقى نفسه (منع تخمين اليوزرات بالتوقيت)
let dummyHashPromise = null;
function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = hashSecret('dummy-password-for-timing');
  return dummyHashPromise;
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

// ---------- التحقق من المدخلات ----------
const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const RECOVERY_RE = /^[0-9]{6}$/;

function validUsername(u) { return typeof u === 'string' && USERNAME_RE.test(u); }
function validPassword(p) { return typeof p === 'string' && p.length >= 6 && p.length <= 64; }
function validRecovery(c) { return typeof c === 'string' && RECOVERY_RE.test(c); }

// ---------- حماية من محاولات التخمين (Rate limit) ----------
class RateLimiter {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.map = new Map();
    setInterval(() => this.cleanup(), 60 * 1000).unref();
  }
  _get(key) {
    const now = Date.now();
    let e = this.map.get(key);
    if (!e || now - e.start > this.windowMs) {
      e = { start: now, count: 0 };
      this.map.set(key, e);
    }
    return e;
  }
  isBlocked(key) { return this._get(key).count >= this.max; }
  hit(key) { this._get(key).count++; }
  reset(key) { this.map.delete(key); }
  retryAfterSec(key) {
    const e = this.map.get(key);
    if (!e) return 0;
    return Math.max(1, Math.ceil((e.start + this.windowMs - Date.now()) / 1000));
  }
  cleanup() {
    const now = Date.now();
    for (const [k, e] of this.map) if (now - e.start > this.windowMs) this.map.delete(k);
  }
}

module.exports = {
  hashSecret, verifySecret, dummyHash, newToken, sha256,
  validUsername, validPassword, validRecovery, RateLimiter,
};
