// التحكم: جويستيك للموبايل + سحب للكاميرا + تقريب بإصبعين + كيبورد وماوس للكمبيوتر
export class Controls {
  constructor(canvas, joyEl, knobEl) {
    this.canvas = canvas;
    this.joyEl = joyEl;
    this.knobEl = knobEl;
    this.move = { x: 0, y: 0 };       // x يمين/شمال ، y قدام/ورا
    this.yaw = Math.PI;               // دوران الكاميرا
    this.pitch = 0.32;
    this.distance = 6.5;
    this.keys = new Set();
    this.jumpPressed = false;
    this.runToggle = false;
    this.brakeHeld = false;
    this.enabled = true;
    this.joy = null;                  // { id, cx, cy }
    this.looks = new Map();           // pointerId -> {x,y}
    this.pinchDist = 0;
    this.lookSensitivity = 0.0055;

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY * 0.01); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.jumpPressed = true; e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseJoy(); });
  }

  zoom(d) { this.distance = Math.max(2.5, Math.min(14, this.distance + d)); }

  onDown(e) {
    if (!this.enabled) return;
    const w = window.innerWidth;
    if (e.pointerType !== 'mouse' && e.clientX < w * 0.42 && !this.joy) {
      this.joy = { id: e.pointerId, cx: e.clientX, cy: e.clientY };
      this.joyEl.style.left = (e.clientX - 60) + 'px';
      this.joyEl.style.top = (e.clientY - 60) + 'px';
      this.joyEl.style.bottom = 'auto';
      this.joyEl.classList.add('active');
      this.knobEl.style.transform = 'translate(0px,0px)';
    } else {
      this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.looks.size === 2) this.pinchDist = this.pinchDistance();
    }
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  pinchDistance() {
    const [a, b] = [...this.looks.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  onMove(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      let dx = e.clientX - this.joy.cx, dy = e.clientY - this.joy.cy;
      const len = Math.hypot(dx, dy), max = 55;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      this.move.x = dx / max; this.move.y = -dy / max;
      this.knobEl.style.transform = `translate(${dx}px,${dy}px)`;
      return;
    }
    const l = this.looks.get(e.pointerId);
    if (!l) return;
    if (this.looks.size === 2) {
      l.x = e.clientX; l.y = e.clientY;
      const d = this.pinchDistance();
      this.zoom((this.pinchDist - d) * 0.03);
      this.pinchDist = d;
      return;
    }
    const dx = e.clientX - l.x, dy = e.clientY - l.y;
    l.x = e.clientX; l.y = e.clientY;
    this.yaw -= dx * this.lookSensitivity;
    this.pitch = Math.max(-0.35, Math.min(1.25, this.pitch + dy * this.lookSensitivity));
  }

  releaseJoy() {
    this.joy = null;
    this.move.x = 0; this.move.y = 0;
    this.knobEl.style.transform = 'translate(0px,0px)';
    this.joyEl.classList.remove('active');
    this.joyEl.style.left = ''; this.joyEl.style.top = ''; this.joyEl.style.bottom = '';
  }

  onUp(e) {
    if (this.joy && e.pointerId === this.joy.id) this.releaseJoy();
    this.looks.delete(e.pointerId);
  }

  // اتجاه الحركة النهائي (جويستيك + كيبورد)
  getInput() {
    let x = this.move.x, y = this.move.y;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    const run = this.runToggle || k.has('ShiftLeft') || k.has('ShiftRight') || (this.joy && Math.hypot(this.move.x, this.move.y) > 0.92);
    const jump = this.jumpPressed; this.jumpPressed = false;
    return { x, y, mag: Math.min(1, len), run, jump };
  }
}

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
}
