/* Postmaster sound engine. Everything you hear is processed here, on the phone:
   source (live PC sound or an uploaded file) -> EQ (8 bands) -> limiter -> [mix meter]
   -> platform (TikTok squash + loudness turn-down) -> [platform meter] -> speaker */
const PM = window.PM = {
  ctx: null, mode: null, playing: true, mix: {}, out: {}, gr: 0, onStats: null, onDrop: null,
  sel: 'ig', ws: null, file: null,
};
let nodes = null, ready = null;

PM.unlock = function () { // call inside a tap: iPhones only start sound from a tap
  if (PM.ctx) { PM.ctx.resume(); return; }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // plays even with the silent switch on
  const ctx = PM.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
  const b = ctx.createBufferSource(); b.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); b.connect(ctx.destination); b.start();
  ctx.resume();
  ready = ctx.audioWorklet.addModule('./worklets.js').then(build);
};

function build() {
  const ctx = PM.ctx, n = nodes = {};
  n.input = ctx.createGain();
  n.eq = Array.from({ length: 8 }, () => ctx.createBiquadFilter());
  n.lim = new AudioWorkletNode(ctx, 'limiter', { outputChannelCount: [2] });
  n.mixMeter = new AudioWorkletNode(ctx, 'meter', { numberOfOutputs: 0 });
  n.plat = ctx.createGain();
  n.dry = ctx.createGain(); n.wet = ctx.createGain(); n.wet.gain.value = 0;
  n.tt = new AudioWorkletNode(ctx, 'squash', { outputChannelCount: [2] }); // TikTok's squash (from the research, until we measure it)
  n.codec = ctx.createBiquadFilter(); n.codec.type = 'lowpass'; n.codec.Q.value = 0.7; // the 128 kbps AAC re-encode drops the very top end
  n.sum = ctx.createGain();
  n.outMeter = new AudioWorkletNode(ctx, 'meter', { numberOfOutputs: 0 });
  n.play = ctx.createGain();
  let prev = n.input; n.eq.forEach(f => { prev.connect(f); prev = f; });
  prev.connect(n.lim); n.lim.connect(n.mixMeter); n.lim.connect(n.plat);
  n.plat.connect(n.dry); n.plat.connect(n.tt); n.tt.connect(n.wet); n.dry.connect(n.sum); n.wet.connect(n.sum);
  n.sum.connect(n.codec); n.codec.connect(n.outMeter); n.codec.connect(n.play); n.play.connect(ctx.destination);
  n.mixMeter.port.onmessage = e => { PM.mix = e.data; platformGain(); PM.onStats && PM.onStats(); };
  n.outMeter.port.onmessage = e => { PM.out = e.data; };
  n.lim.port.onmessage = e => { PM.gr = PM.gr * 0.7 + e.data.gr * 0.3; };
  if (PM.lastApply) PM.apply(...PM.lastApply);
}

/* ---- how each platform treats the song: the turn-down is worked out from the measured loudness ---- */
const PLATFORM = { orig: m => 0, ig: m => Math.min(0, -14 - m), sp: m => Math.min(0, -14 - m), yt: m => Math.min(0, -14 - m),
  am: m => Math.min(0, -16 - m), tt: m => 0 }; // TikTok: no turn-down; its squash itself brings it 2-3 dB lower
PM.mixLufs = () => PM.mix.I ?? (PM.mix.playing ? PM.mix.S : null);
PM.platformDb = id => { const m = PM.mixLufs(); return m == null || !isFinite(m) ? 0 : PLATFORM[id](m); };
function platformGain() {
  if (!nodes) return;
  const t = PM.ctx.currentTime, db = PM.platformDb(PM.sel);
  nodes.plat.gain.setTargetAtTime(Math.pow(10, db / 20), t, 0.25);
  const tt = PM.sel === 'tt';
  nodes.wet.gain.setTargetAtTime(tt ? 1 : 0, t, 0.03); nodes.dry.gain.setTargetAtTime(tt ? 0 : 1, t, 0.03);
  const aac = PM.sel === 'ig' || tt; // Instagram: measured on a Based reel (Dec 2026): ~70 kbps AAC, nothing above ~18 kHz, -14.1 LUFS, peaks -1.0
  nodes.codec.frequency.setTargetAtTime(aac ? 18000 : Math.min(22000, PM.ctx.sampleRate / 2 - 200), t, 0.03);
}

/* ---- settings from the screens -> the sound ---- */
PM.apply = function (state, eq, sel) {
  PM.lastApply = [state, eq, sel]; PM.sel = sel;
  if (!nodes) return;
  const t = PM.ctx.currentTime;
  eq.bands.forEach((b, i) => {
    const f = nodes.eq[i], on = eq.on && b.on;
    const type = !on ? 'peaking' : b.type === 'Low cut' ? 'highpass' : b.type === 'High cut' ? 'lowpass' : 'peaking';
    if (f.type !== type) f.type = type;
    f.frequency.setTargetAtTime(b.f, t, 0.01); f.Q.setTargetAtTime(b.q, t, 0.01);
    f.gain.setTargetAtTime(on && type === 'peaking' ? b.g : 0, t, 0.01);
  });
  nodes.lim.port.postMessage({ on: state.limOn, gain: state.gain, ceil: state.ceil, release: state.release, auto: state.auto,
    look: [1.5, 3, 6][state.look], mode: state.mode });
  platformGain();
};

PM.setPlaying = function (on) {
  PM.playing = on;
  if (PM.mode === 'file') { on ? playFile() : pauseFile(); }
  if (nodes) nodes.play.gain.setTargetAtTime(on ? 1 : 0, PM.ctx.currentTime, 0.02);
  keepAwake(on);
};

/* ---- live: sound from the PC helper ---- */
PM.urlFor = host => (location.protocol === 'https:' ? 'wss://' : 'ws://') + host.replace(/:5310$/, location.protocol === 'https:' ? ':5310' : ':5312');
PM.probe = host => new Promise((resolve, reject) => { // is the computer there? (no sound involved)
  let ws; try { ws = new WebSocket(PM.urlFor(host)); } catch (e) { return reject(e); }
  const t = setTimeout(() => { try { ws.close(); } catch (e) {} reject(new Error('timeout')); }, 5000);
  ws.onmessage = () => { clearTimeout(t); ws.onmessage = null; ws.close(); resolve(); };
  ws.onerror = () => { clearTimeout(t); reject(new Error('cannot reach')); };
});
PM.connect = function (host) {
  return new Promise(async (resolve, reject) => {
    await ready;
    PM.disconnect();
    const url = PM.urlFor(host);
    let ok = false, ws;
    try { ws = PM.ws = new WebSocket(url); } catch (e) { return reject(e); }
    ws.binaryType = 'arraybuffer';
    if (!nodes.stream) { nodes.stream = new AudioWorkletNode(PM.ctx, 'stream-in', { numberOfInputs: 0, outputChannelCount: [2] }); }
    const timer = setTimeout(() => { if (!ok) { ws.close(); reject(new Error('timeout')); } }, 6000);
    ws.onmessage = e => {
      if (typeof e.data === 'string') {
        const h = JSON.parse(e.data);
        nodes.stream.port.postMessage({ hello: true, rate: h.rate, ch: h.ch });
        if (!ok) {
          ok = true; clearTimeout(timer); stopFile(); PM.mode = 'live'; PM.device = h.device; PM.host = host;
          nodes.stream.connect(nodes.input); nodes.mixMeter.port.postMessage({ reset: true }); nodes.outMeter.port.postMessage({ reset: true });
          PM.setPlaying(true); resolve(h);
        }
        return;
      }
      nodes.stream.port.postMessage(e.data, [e.data]);
    };
    ws.onerror = () => { if (!ok) { clearTimeout(timer); reject(new Error('cannot reach')); } };
    ws.onclose = () => { if (ok && PM.ws === ws) { PM.mode = null; PM.onDrop && PM.onDrop(); } };
  });
};
PM.disconnect = function () {
  if (PM.ws) { const w = PM.ws; PM.ws = null; try { w.close(); } catch (e) {} }
  if (nodes && nodes.stream) { try { nodes.stream.disconnect(); } catch (e) {} }
};

/* ---- an uploaded file: decoded and played right here on the phone, no PC needed ---- */
let src = null, startAt = 0, offset = 0;
PM.loadFile = async function (file) {
  await ready;
  const buf = await PM.ctx.decodeAudioData(await file.arrayBuffer());
  PM.disconnect(); stopFile();
  PM.file = buf; PM.fileName = file.name.replace(/\.[^.]+$/, ''); PM.mode = 'file'; offset = 0;
  nodes.mixMeter.port.postMessage({ reset: true }); nodes.outMeter.port.postMessage({ reset: true });
  PM.setPlaying(true);
};
function playFile() {
  if (!PM.file || src) return;
  if (offset >= PM.file.duration - 0.05) offset = 0;
  src = PM.ctx.createBufferSource(); src.buffer = PM.file; src.connect(nodes.input);
  src.onended = () => { if (src && PM.ctx.currentTime - startAt + offset >= PM.file.duration - 0.1) { src = null; offset = 0; PM.playing = false; PM.onEnded && PM.onEnded(); } };
  startAt = PM.ctx.currentTime; src.start(0, offset);
}
function pauseFile() { if (!src) return; offset += PM.ctx.currentTime - startAt; const s = src; src = null; s.onended = null; s.stop(); }
function stopFile() { pauseFile(); offset = 0; if (PM.mode === 'file') PM.mode = null; }

/* ---- keep the screen on while it plays (iPhones stop web sound when the screen locks) ---- */
let lock = null;
async function keepAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; }
    if (!on && lock) { lock.release(); lock = null; }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(PM.playing && !!PM.mode); PM.ctx && PM.ctx.resume(); } });
