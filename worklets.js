/* Postmaster sound processors. They run on the phone's audio thread, so the 3D screens can never make the sound stutter. */

/* ---- live sound from the PC: a small buffer that smooths out Wi-Fi hiccups ---- */
class StreamIn extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = sampleRate * 4; this.L = new Float32Array(this.size); this.R = new Float32Array(this.size);
    this.w = 0; this.r = 0; this.ratio = 1; this.ch = 2; this.started = false; this.target = 0.09 * sampleRate; // ~90 ms of cushion: short delay, still rides out Wi-Fi hiccups
    this.port.onmessage = e => {
      const m = e.data;
      if (m.hello) { this.ratio = m.rate / sampleRate; this.ch = m.ch; this.w = 0; this.r = 0; this.started = false; return; }
      const a = new Float32Array(m), ch = this.ch, n = a.length / ch;
      for (let i = 0; i < n; i++) {
        const j = this.w % this.size;
        this.L[j] = a[i * ch]; this.R[j] = ch > 1 ? a[i * ch + 1] : a[i * ch]; this.w++;
      }
      const ahead = this.w - this.r;
      if (ahead > this.size * 0.9 || ahead > 0.6 * sampleRate * this.ratio) this.r = this.w - this.target * this.ratio; // fell behind: catch up
    };
  }
  process(_, outs) {
    const [oL, oR] = outs[0], n = oL.length, ratio = this.ratio;
    const ahead = this.w - this.r;
    if (!this.started) { if (ahead >= this.target * ratio) this.started = true; else { oL.fill(0); oR.fill(0); return true; } }
    if (ahead < n * ratio + 2) { this.started = false; oL.fill(0); oR.fill(0); return true; } // ran dry: wait for more
    // a tiny speed nudge keeps the buffer near its target without audible jumps
    const drift = (ahead / ratio - this.target) / sampleRate, step = ratio * (1 + Math.max(-0.002, Math.min(0.002, drift * 0.01)));
    let r = this.r;
    for (let i = 0; i < n; i++) {
      const k = Math.floor(r), f = r - k, a = k % this.size, b = (k + 1) % this.size;
      oL[i] = this.L[a] + (this.L[b] - this.L[a]) * f; oR[i] = this.R[a] + (this.R[b] - this.R[a]) * f;
      r += step;
    }
    this.r = r;
    return true;
  }
}
registerProcessor('stream-in', StreamIn);

/* ---- limiter, modelled on Ableton's: gain in, a hard ceiling, lookahead, release ---- */
class Limiter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.p = { on: true, gain: 0, ceil: -1, release: 200, auto: true, look: 3, mode: 2 };
    this.env = 1; this.grMax = 0; this.frames = 0; this.setup();
    this.port.onmessage = e => { const old = this.p.look; Object.assign(this.p, e.data); if (this.p.look !== old) this.setup(); };
  }
  setup() {
    const L = Math.max(4, Math.round(this.p.look / 1000 * sampleRate)); this.L = L;
    this.dL = new Float32Array(L); this.dR = new Float32Array(L); this.hold = new Float32Array(L).fill(1);
    this.box = new Float32Array(L).fill(1); this.sum = L; this.i = 0; this.dq = []; this.n = 0; this.pl = 0; this.pr = 0;
  }
  process(ins, outs) {
    const inp = ins[0], out = outs[0]; if (!inp || !inp.length) return true;
    const iL = inp[0], iR = inp[1] || inp[0], oL = out[0], oR = out[1], N = oL.length, p = this.p;
    if (!p.on) { oL.set(iL); oR.set(iR); this.grMax = 0; this.report(N); return true; }
    const g = Math.pow(10, p.gain / 20), tpMargin = p.mode === 2 ? 0.5 : 0, c = Math.pow(10, (p.ceil - tpMargin) / 20);
    const relMs = p.auto ? 50 : p.release, rel = 1 - Math.exp(-1 / (relMs / 1000 * sampleRate));
    const L = this.L; // Auto release is fast (50 ms), like Ableton's when you slam it
    for (let s = 0; s < N; s++) {
      const l = iL[s] * g, r = iR[s] * g;
      // the peak, with a rough guess at the peak between samples (true peak)
      let pk = Math.max(Math.abs(l), Math.abs(r));
      if (p.mode === 2) pk = Math.max(pk, Math.abs((l + this.pl) * 0.5) * 1.06, Math.abs((r + this.pr) * 0.5) * 1.06);
      this.pl = l; this.pr = r;
      const need = pk > c ? c / pk : 1;
      // lowest gain needed across the lookahead window, then smoothed across the same window: never misses a peak
      const t = this.n++;
      while (this.dq.length && this.dq[this.dq.length - 1][1] >= need) this.dq.pop();
      this.dq.push([t, need]); while (this.dq[0][0] <= t - L) this.dq.shift();
      const held = this.dq[0][1], j = this.i;
      this.sum += held - this.box[j]; this.box[j] = held;
      const sm = this.sum / L;
      this.env = sm < this.env ? sm : this.env + (sm - this.env) * rel;
      const dl = this.dL[j], dr = this.dR[j]; this.dL[j] = l; this.dR[j] = r; this.i = (j + 1) % L;
      let yl = dl * this.env, yr = dr * this.env;
      if (p.mode === 1) { // soft clip: rounds off what is left instead of a hard wall
        const k = c * 1.12; yl = k * Math.tanh(yl / k); yr = k * Math.tanh(yr / k);
      }
      oL[s] = yl; oR[s] = yr;
      const gr = -20 * Math.log10(Math.max(this.env, 1e-6)); if (gr > this.grMax) this.grMax = gr;
    }
    this.report(N);
    return true;
  }
  report(N) {
    this.frames += N;
    if (this.frames > sampleRate / 20) { this.port.postMessage({ gr: this.grMax }); this.grMax = 0; this.frames = 0; }
  }
}
registerProcessor('limiter', Limiter);

/* ---- loudness meter, the way the platforms measure (ITU BS.1770 / EBU R128) ---- */
function kWeights(fs) { // the two K-weighting filters, worked out for this sample rate
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / fs), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / fs);
  const s2 = { b: [1, -2, 1], a: [2 * (K * K - 1) / (1 + K / Q + K * K), (1 - K / Q + K * K) / (1 + K / Q + K * K)] };
  return [s1, s2];
}
class Meter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.f = kWeights(sampleRate); this.z = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    this.hop = Math.round(sampleRate / 10); this.acc = 0; this.cnt = 0; this.hops = [];
    this.prev = [0, 0, 0, 0, 0, 0]; this.quiet = 0; this.reset();
    this.port.onmessage = e => { if (e.data.reset) this.reset(); };
  }
  reset() { this.blocks = []; this.tp = -Infinity; this.maxS = -Infinity; this.hops = []; this.waiting = true; }
  biq(x, s, z) { const y = s.b[0] * x + z[0]; z[0] = s.b[1] * x - s.a[0] * y + z[1]; z[1] = s.b[2] * x - s.a[1] * y; return y; }
  process(ins) {
    const inp = ins[0]; if (!inp || !inp.length) return true;
    const L = inp[0], R = inp[1] || inp[0], n = L.length;
    let pk = 0;
    for (let i = 0; i < n; i++) {
      const l = L[i], r = R[i];
      const kl = this.biq(this.biq(l, this.f[0], this.z[0]), this.f[1], this.z[1]);
      const kr = this.biq(this.biq(r, this.f[0], this.z[2]), this.f[1], this.z[3]);
      this.acc += kl * kl + kr * kr;
      // true peak: check between samples too (cubic curve through the neighbours, 4x)
      const p = this.prev; p.shift(); p.push(Math.abs(l) >= Math.abs(r) ? l : r); // the louder side
      const q = [p[2], p[3], p[4], p[5]];
      let m = Math.max(Math.abs(l), Math.abs(r));
      for (const t of [0.25, 0.5, 0.75]) {
        const v = q[1] + 0.5 * t * (q[2] - q[0] + t * (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3] + t * (3 * (q[1] - q[2]) + q[3] - q[0])));
        if (Math.abs(v) > m) m = Math.abs(v);
      }
      if (m > pk) pk = m;
      if (++this.cnt >= this.hop) { this.hops.push(this.acc / this.hop); this.acc = 0; this.cnt = 0; this.step(); }
    }
    if (pk > 0) { const db = 20 * Math.log10(pk); if (!this.waiting && db > this.tp) this.tp = db; }
    return true;
  }
  step() { // every 100 ms
    const h = this.hops, lufs = ms => -0.691 + 10 * Math.log10(Math.max(ms, 1e-12));
    if (h.length > 30) h.shift();
    const mom = h.slice(-4), M = lufs(mom.reduce((a, b) => a + b, 0) / mom.length);
    const S = lufs(h.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, h.length));
    // "since you hit play": 1.5 s of silence, then sound again, starts a fresh measurement
    if (M < -70) { this.quiet++; if (this.quiet > 15 && !this.waiting) { this.waiting = true; } }
    else { if (this.waiting) { this.reset(); this.waiting = false; this.hops = h.slice(-4); } this.quiet = 0; }
    if (!this.waiting && h.length >= 4) { this.blocks.push(mom.reduce((a, b) => a + b, 0) / 4); if (h.length >= 30 && S > this.maxS) this.maxS = S; }
    let I = null;
    if (this.blocks.length) { // gated integrated loudness, as the platforms measure the whole song
      const abs = this.blocks.filter(b => lufs(b) > -70);
      if (abs.length) {
        const rel = lufs(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
        const g = abs.filter(b => lufs(b) > rel);
        if (g.length) I = lufs(g.reduce((a, b) => a + b, 0) / g.length);
      }
    }
    this.port.postMessage({ M, S, I, tp: this.tp, maxS: this.maxS, playing: !this.waiting, secs: this.blocks.length / 10 });
  }
}
registerProcessor('meter', Meter);

/* ---- TikTok's squash, from the research: soft knee, about -12 dB threshold, very high ratio, no make-up gain ---- */
class Squash extends AudioWorkletProcessor {
  constructor() { super(); this.env = 0; this.p = { thr: -12, ratio: 20, knee: 10, att: 0.003, rel: 0.1 }; this.port.onmessage = e => Object.assign(this.p, e.data); }
  process(ins, outs) {
    const inp = ins[0], out = outs[0]; if (!inp || !inp.length) return true;
    const iL = inp[0], iR = inp[1] || inp[0], oL = out[0], oR = out[1], p = this.p;
    const a = Math.exp(-1 / (p.att * sampleRate)), r = Math.exp(-1 / (p.rel * sampleRate)), k2 = p.knee / 2;
    for (let i = 0; i < iL.length; i++) {
      const x = 20 * Math.log10(Math.max(Math.abs(iL[i]), Math.abs(iR[i]), 1e-9)), d = x - p.thr;
      const over = d <= -k2 ? 0 : d >= k2 ? d * (1 - 1 / p.ratio) : (1 - 1 / p.ratio) * (d + k2) * (d + k2) / (2 * p.knee);
      this.env = over > this.env ? a * this.env + (1 - a) * over : r * this.env + (1 - r) * over;
      const g = Math.pow(10, -this.env / 20); oL[i] = iL[i] * g; oR[i] = iR[i] * g;
    }
    return true;
  }
}
registerProcessor('squash', Squash);
