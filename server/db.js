'use strict';
// طبقة قاعدة البيانات:
//  - لو فيه DATABASE_URL (PostgreSQL على Railway) => بنستخدم Postgres
//  - غير كده => ملف JSON محلي (للتجربة على جهازك بس)
const fs = require('fs');
const path = require('path');

function normAccount(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    usernameLower: row.username_lower,
    passHash: row.pass_hash,
    recoveryHash: row.recovery_hash,
    character: row.char_data || null,
    charNameLower: row.char_name_lower || null,
    xp: Number(row.xp || 0),
    pos: row.pos || null,
    createdAt: row.created_at,
  };
}

// ================= PostgreSQL =================
class PgStore {
  constructor(url) {
    const { Pool } = require('pg');
    const isInternal = /\.railway\.internal|localhost|127\.0\.0\.1/.test(url);
    const ssl = process.env.PGSSL === 'false' || isInternal ? false : { rejectUnauthorized: false };
    this.pool = new Pool({ connectionString: url, ssl, max: 10 });
    this.kind = 'postgres';
  }
  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS accounts (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        pass_hash TEXT NOT NULL,
        recovery_hash TEXT NOT NULL,
        char_data JSONB,
        char_name_lower TEXT UNIQUE,
        xp INTEGER NOT NULL DEFAULT 0,
        pos JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_account_idx ON sessions(account_id);
    `);
    await this.pool.query('DELETE FROM sessions WHERE expires_at < NOW()');
  }
  async getAccountByUsername(u) {
    const r = await this.pool.query('SELECT * FROM accounts WHERE username_lower=$1', [u.toLowerCase()]);
    return normAccount(r.rows[0]);
  }
  async getAccountById(id) {
    const r = await this.pool.query('SELECT * FROM accounts WHERE id=$1', [id]);
    return normAccount(r.rows[0]);
  }
  async createAccount({ username, passHash, recoveryHash }) {
    try {
      const r = await this.pool.query(
        'INSERT INTO accounts (username, username_lower, pass_hash, recovery_hash) VALUES ($1,$2,$3,$4) RETURNING *',
        [username, username.toLowerCase(), passHash, recoveryHash]);
      return normAccount(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return null; // اليوزر موجود
      throw e;
    }
  }
  async isCharNameTaken(nameLower, exceptId) {
    const r = await this.pool.query('SELECT id FROM accounts WHERE char_name_lower=$1 AND id<>$2', [nameLower, exceptId]);
    return r.rows.length > 0;
  }
  async updatePassword(id, passHash) {
    await this.pool.query('UPDATE accounts SET pass_hash=$1 WHERE id=$2', [passHash, id]);
  }
  async updateCharacter(id, character, charNameLower) {
    try {
      await this.pool.query('UPDATE accounts SET char_data=$1, char_name_lower=$2 WHERE id=$3', [character, charNameLower, id]);
      return true;
    } catch (e) {
      if (e.code === '23505') return false;
      throw e;
    }
  }
  async updateProgress(id, xp, pos) {
    await this.pool.query('UPDATE accounts SET xp=$1, pos=$2 WHERE id=$3', [xp, pos, id]);
  }
  async createSession(tokenHash, accountId, expiresAt) {
    await this.pool.query('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1,$2,$3)', [tokenHash, accountId, new Date(expiresAt)]);
  }
  async getSession(tokenHash) {
    const r = await this.pool.query('SELECT account_id, expires_at FROM sessions WHERE token_hash=$1', [tokenHash]);
    if (!r.rows[0]) return null;
    return { accountId: Number(r.rows[0].account_id), expiresAt: new Date(r.rows[0].expires_at).getTime() };
  }
  async deleteSession(tokenHash) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash]);
  }
  async deleteSessionsForAccount(id) {
    await this.pool.query('DELETE FROM sessions WHERE account_id=$1', [id]);
  }
  async close() { await this.pool.end(); }
}

// ================= ملف JSON (للتجربة المحلية) =================
class FileStore {
  constructor(file) {
    this.file = file;
    this.kind = 'file';
    this.data = { nextId: 1, accounts: [], sessions: [] };
    this.saveTimer = null;
  }
  async init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) {
      this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    }
    const now = Date.now();
    this.data.sessions = this.data.sessions.filter(s => s.expires_at > now);
    this._saveNow();
  }
  _save() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this._saveNow(); }, 200);
  }
  _saveNow() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file); // كتابة آمنة: مفيش ملف بايظ لو السيرفر وقع
  }
  _find(fn) { return this.data.accounts.find(fn); }
  async getAccountByUsername(u) { return normAccount(this._find(a => a.username_lower === u.toLowerCase())); }
  async getAccountById(id) { return normAccount(this._find(a => a.id === id)); }
  async createAccount({ username, passHash, recoveryHash }) {
    if (this._find(a => a.username_lower === username.toLowerCase())) return null;
    const row = {
      id: this.data.nextId++, username, username_lower: username.toLowerCase(),
      pass_hash: passHash, recovery_hash: recoveryHash, char_data: null, char_name_lower: null,
      xp: 0, pos: null, created_at: new Date().toISOString(),
    };
    this.data.accounts.push(row);
    this._save();
    return normAccount(row);
  }
  async isCharNameTaken(nameLower, exceptId) {
    return !!this._find(a => a.char_name_lower === nameLower && a.id !== exceptId);
  }
  async updatePassword(id, passHash) {
    const a = this._find(x => x.id === id); if (a) { a.pass_hash = passHash; this._save(); }
  }
  async updateCharacter(id, character, charNameLower) {
    if (await this.isCharNameTaken(charNameLower, id)) return false;
    const a = this._find(x => x.id === id); if (a) { a.char_data = character; a.char_name_lower = charNameLower; this._save(); }
    return true;
  }
  async updateProgress(id, xp, pos) {
    const a = this._find(x => x.id === id); if (a) { a.xp = xp; a.pos = pos; this._save(); }
  }
  async createSession(tokenHash, accountId, expiresAt) {
    this.data.sessions.push({ token_hash: tokenHash, account_id: accountId, expires_at: expiresAt }); this._save();
  }
  async getSession(tokenHash) {
    const s = this.data.sessions.find(x => x.token_hash === tokenHash);
    return s ? { accountId: s.account_id, expiresAt: s.expires_at } : null;
  }
  async deleteSession(tokenHash) {
    this.data.sessions = this.data.sessions.filter(x => x.token_hash !== tokenHash); this._save();
  }
  async deleteSessionsForAccount(id) {
    this.data.sessions = this.data.sessions.filter(x => x.account_id !== id); this._save();
  }
  async close() { if (this.saveTimer) { clearTimeout(this.saveTimer); this._saveNow(); } }
}

function createStore() {
  if (process.env.DATABASE_URL) return new PgStore(process.env.DATABASE_URL);
  const file = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');
  return new FileStore(file);
}

module.exports = { createStore };
