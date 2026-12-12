// Procedural audio (WebAudio). No audio files shipped: everything is synthesized at runtime.
let AC = null, master = null, sfxG = null, musG = null, crowdG = null, noiseBuf = null;
let crowdSrc = null, musicTimer = 0, musicStep = 0, musicNext = 0;
const cfg = { sound: true, music: true };

function ensure() {
  if (AC) return AC;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  try {
    AC = new C();
    master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination);
    sfxG = AC.createGain(); sfxG.gain.value = 0.8; sfxG.connect(master);
    musG = AC.createGain(); musG.gain.value = 0.16; musG.connect(master);
    crowdG = AC.createGain(); crowdG.gain.value = 0; crowdG.connect(master);
    const len = AC.sampleRate * 2;
    noiseBuf = AC.createBuffer(1, len, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { AC = null; }
  return AC;
}

function env(g, t, a, d, peak) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(f, dur, type, vol, slide, delay, dest) {
  if (!AC || !cfg.sound) return;
  const t = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(slide, 20), t + dur);
  env(g, t, 0.005, dur, vol);
  o.connect(g); g.connect(dest || sfxG);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, ftype, f0, f1, vol, delay, q) {
  if (!AC || !cfg.sound) return;
  const t = AC.currentTime + (delay || 0);
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = ftype || 'bandpass';
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  f.Q.value = q || 1;
  const g = AC.createGain();
  env(g, t, 0.004, dur, vol);
  s.connect(f); f.connect(g); g.connect(sfxG);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}

const SFX = {
  click: () => tone(660, 0.06, 'triangle', 0.25),
  back: () => tone(420, 0.07, 'triangle', 0.22),
  hit: () => { noise(0.07, 'bandpass', 1800, 900, 0.7, 0, 1.2); tone(220, 0.08, 'triangle', 0.35, 120); },
  hitSoft: () => { noise(0.05, 'bandpass', 1200, 700, 0.35, 0, 1); tone(300, 0.05, 'sine', 0.2, 180); },
  smash: () => { noise(0.12, 'bandpass', 2400, 600, 0.9, 0, 1.4); tone(160, 0.14, 'sawtooth', 0.3, 70); },
  pop: () => { tone(900, 0.04, 'square', 0.25, 600); noise(0.03, 'highpass', 3000, 0, 0.3); },
  bounce: () => tone(260, 0.1, 'sine', 0.5, 110),
  ballTable: () => tone(1500, 0.03, 'triangle', 0.35, 1100),
  thud: () => { tone(90, 0.16, 'sine', 0.7, 45); noise(0.08, 'lowpass', 500, 120, 0.5); },
  punch: () => { tone(130, 0.14, 'sine', 0.8, 45); noise(0.09, 'lowpass', 900, 150, 0.7); },
  punchHard: () => { tone(95, 0.22, 'sine', 1, 35); noise(0.16, 'lowpass', 1200, 120, 0.9); },
  block: () => { tone(200, 0.07, 'triangle', 0.4, 120); noise(0.05, 'bandpass', 700, 400, 0.4); },
  swish: () => noise(0.22, 'bandpass', 3500, 900, 0.45, 0, 0.8),
  net: () => { noise(0.35, 'bandpass', 2500, 1500, 0.4, 0, 1.5); },
  rim: () => { tone(900, 0.25, 'triangle', 0.4, 700); tone(1350, 0.2, 'sine', 0.2, 1000); },
  whistle: () => { tone(2850, 0.35, 'sine', 0.35, 2750); tone(3010, 0.35, 'sine', 0.25, 2900); },
  buzzer: () => { tone(180, 0.55, 'sawtooth', 0.45); tone(184, 0.55, 'square', 0.2); },
  bell: () => { tone(880, 1.2, 'triangle', 0.45); tone(1320, 1.0, 'sine', 0.3); tone(1760, 0.7, 'sine', 0.15); },
  clap: () => { for (let i = 0; i < 6; i++) noise(0.06, 'bandpass', 1800, 0, 0.35, i * 0.07, 0.7); },
  cheer: () => { noise(1.3, 'bandpass', 700, 1100, 0.55, 0, 0.5); noise(1.1, 'bandpass', 1500, 1900, 0.3, 0.1, 0.5); },
  groan: () => noise(0.9, 'bandpass', 500, 250, 0.4, 0, 0.6),
  splash: () => { noise(0.6, 'lowpass', 2500, 300, 0.8, 0, 0.7); noise(0.3, 'highpass', 3500, 0, 0.35); },
  waterStroke: () => noise(0.18, 'bandpass', 900, 500, 0.3, 0, 0.8),
  beep: () => tone(880, 0.12, 'square', 0.22),
  go: () => tone(1320, 0.35, 'square', 0.28),
  coin: () => { tone(988, 0.08, 'square', 0.2); tone(1319, 0.2, 'square', 0.2, 0, 0.08); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.35, 0, i * 0.12)); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.32, 'triangle', 0.3, 0, i * 0.16)); },
  levelup: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'square', 0.2, 0, i * 0.08)); },
  step: () => noise(0.03, 'bandpass', 900, 0, 0.15, 0, 1),
  tick: () => tone(1800, 0.02, 'square', 0.12),
  clang: () => { tone(2100, 0.25, 'square', 0.18, 1900); tone(3300, 0.18, 'sine', 0.2); noise(0.05, 'highpass', 4000, 0, 0.3); },
  twang: () => { tone(300, 0.3, 'sawtooth', 0.15, 180); noise(0.12, 'bandpass', 2500, 800, 0.3); },
  arrow: () => noise(0.25, 'bandpass', 4000, 1500, 0.4, 0, 1),
  thunk: () => { tone(140, 0.1, 'triangle', 0.6, 70); noise(0.05, 'lowpass', 800, 0, 0.4); },
  lift: () => { tone(80, 0.5, 'sawtooth', 0.15, 60); },
  clank: () => { tone(500, 0.15, 'square', 0.15, 300); noise(0.08, 'bandpass', 1500, 500, 0.4); },
  skate: () => noise(0.25, 'bandpass', 1200, 800, 0.22, 0, 0.7),
  land: () => { tone(110, 0.12, 'sine', 0.6, 60); noise(0.06, 'lowpass', 700, 0, 0.4); },
  gun: () => { noise(0.1, 'lowpass', 3000, 400, 0.6); tone(900, 0.06, 'square', 0.2, 300); },
  chime: () => { tone(1568, 0.5, 'sine', 0.25); tone(2093, 0.4, 'sine', 0.15, 0, 0.05); },
};

function startCrowd() {
  if (!AC || crowdSrc) return;
  crowdSrc = AC.createBufferSource(); crowdSrc.buffer = noiseBuf; crowdSrc.loop = true;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.4;
  const l = AC.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 1400;
  crowdSrc.connect(f); f.connect(l); l.connect(crowdG);
  crowdSrc.start();
}

// pentatonic menu groove
const BASS = [55, 55, 82.4, 73.4, 65.4, 65.4, 82.4, 98];
const ARP = [220, 261.6, 329.6, 392, 329.6, 261.6, 293.7, 349.2];
function musicTick() {
  if (!AC || !cfg.music) return;
  while (musicNext < AC.currentTime + 0.25) {
    const t = Math.max(musicNext, AC.currentTime);
    const i = musicStep % 8;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.value = BASS[(musicStep >> 1) % 8];
    env(g, t, 0.01, 0.28, 0.5); o.connect(g); g.connect(musG); o.start(t); o.stop(t + 0.35);
    const o2 = AC.createOscillator(), g2 = AC.createGain();
    o2.type = 'sine'; o2.frequency.value = ARP[(i + ((musicStep >> 3) % 3)) % 8] * (musicStep % 16 > 7 ? 2 : 1);
    env(g2, t + 0.12, 0.01, 0.2, 0.28); o2.connect(g2); g2.connect(musG); o2.start(t + 0.12); o2.stop(t + 0.4);
    musicStep++; musicNext += 0.26;
  }
}

let muted = false;
export const Sound = {
  mute(v) { muted = !!v; },
  init() { // call from a user gesture
    ensure();
    if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) { /* ignore */ } }
    if (AC) startCrowd();
  },
  apply(s) {
    cfg.sound = !!s.sound; cfg.music = !!s.music;
    if (!cfg.music) this.stopMusic();
  },
  sfx(name, v) {
    if (!cfg.sound || muted) return;
    if (!AC) { ensure(); if (!AC) return; }
    if (AC.state === 'suspended') { try { AC.resume(); } catch (e) { /* ignore */ } }
    const f = SFX[name]; if (f) { try { f(v); } catch (e) { /* ignore */ } }
  },
  crowd(level) { // 0..1 ambience loudness
    if (!AC || !crowdG || muted) return;
    const v = cfg.sound ? Math.max(0, Math.min(1, level)) * 0.16 : 0;
    crowdG.gain.setTargetAtTime(v, AC.currentTime, 0.4);
  },
  startMusic() {
    if (!cfg.music) return;
    ensure(); if (!AC || musicTimer) return;
    musicNext = AC.currentTime + 0.1; musicStep = 0;
    musicTimer = setInterval(musicTick, 90);
  },
  stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = 0; } },
  suspend() { if (AC && AC.state === 'running') { try { AC.suspend(); } catch (e) { /* ignore */ } } },
  resume() { if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) { /* ignore */ } } },
};
export function vibrate(ms, on) { if (on && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignore */ } } }
