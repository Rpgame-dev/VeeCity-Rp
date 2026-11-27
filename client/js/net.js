// الاتصال بالسيرفر عن طريق WebSocket
export class Net {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.pending = [];
    this.connected = false;
  }

  static url() {
    const cfg = window.GAME_CONFIG || {};
    let base = (cfg.SERVER_URL || '').trim().replace(/\/+$/, '');
    if (!base) base = location.origin;
    if (/^https?:\/\//.test(base)) base = base.replace(/^http/, 'ws');
    else if (!/^wss?:\/\//.test(base)) base = 'wss://' + base;
    return base + '/ws';
  }

  connect(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const ws = new WebSocket(Net.url());
      this.ws = ws;
      const timer = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch (e) { /* */ } reject(new Error('timeout')); } }, timeoutMs);
      ws.onopen = () => { if (done) return; done = true; clearTimeout(timer); this.connected = true; resolve(); };
      ws.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('connect failed')); } };
      ws.onclose = () => {
        const was = this.connected;
        this.connected = false;
        for (const p of this.pending) p.reject(new Error('closed'));
        this.pending = [];
        if (ws === this.ws) this.emit('_close', { wasConnected: was });
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        const i = this.pending.findIndex(p => p.types.includes(m.t));
        if (i >= 0) { const p = this.pending.splice(i, 1)[0]; clearTimeout(p.timer); p.resolve(m); return; }
        this.emit(m.t, m);
      };
    });
  }

  on(type, fn) { this.handlers.set(type, fn); }
  emit(type, m) { const h = this.handlers.get(type); if (h) h(m); }

  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }

  // بيبعت طلب ويستنى أول رد من الأنواع المطلوبة أو error
  request(m, okTypes, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const p = { types: [...okTypes, 'error'], resolve, reject };
      p.timer = setTimeout(() => { const i = this.pending.indexOf(p); if (i >= 0) this.pending.splice(i, 1); reject(new Error('timeout')); }, timeoutMs);
      this.pending.push(p);
      this.send(m);
    });
  }

  close() { if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (e) { /* */ } } }
}
