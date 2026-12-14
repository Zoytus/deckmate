/**
 * Motor de áudio unificado (Web Audio): sons táteis de madeira para peças, acordes harmônicos
 * para cartas de tática (ataque, mate, ameaça) e fanfarra cristalina ao executar uma tática.
 * Um único AudioContext com controle de volume mestre e variação orgânica sutil.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

let masterVolume = (() => {
  const raw = Number(localStorage.getItem('deckmate-vol'));
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 0.78;
})();

export function getVolume(): number {
  return masterVolume;
}

export function setVolume(v: number): void {
  masterVolume = Math.max(0, Math.min(1, v));
  localStorage.setItem('deckmate-vol', String(Math.round(masterVolume * 100) / 100));
  if (master && ctx) master.gain.setTargetAtTime(masterVolume, ctx.currentTime, 0.02);
}

function unlock(): void {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = masterVolume;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
      return;
    }
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  void ctx.resume();
}

window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

const jitter = (pct = 0.04) => 1 + (Math.random() * 2 - 1) * pct;

/** Batida tátil de peça de madeira/mármore: transiente filtrado + ressonância grave encorpada. */
function knock(at: number, vol: number, tone: number, body = 1, crisp = 1): void {
  if (!ctx || !master || !noise) return;
  const f = tone * jitter(0.04);

  // Transiente de impacto (ruído filtrado em banda estreita)
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = f;
  bp.Q.value = 2.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol * crisp, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0008, at + 0.065);
  src.connect(bp).connect(g).connect(master);
  src.start(at, Math.random() * 0.12);
  src.stop(at + 0.085);

  // Corpo grave de madeira (seno com queda rápida de afinação)
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime((f / 6.8) * jitter(0.02), at);
  o.frequency.exponentialRampToValueAtTime(f / 14.5, at + 0.075);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, at);
  og.gain.linearRampToValueAtTime(vol * 0.85 * body, at + 0.003);
  og.gain.exponentialRampToValueAtTime(0.0008, at + 0.11);
  o.connect(og).connect(master);
  o.start(at);
  o.stop(at + 0.13);
}

/** Nota suave com filtro passa-baixa para brilho sem fadiga em sessões longas. */
function bell(at: number, freq: number, dur: number, vol: number, type: OscillatorType = 'triangle', cutoff = 3200): void {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(cutoff, at);
  lp.frequency.exponentialRampToValueAtTime(Math.max(420, cutoff * 0.35), at + dur);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0006, at + dur);

  o.connect(lp).connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.03);
}

function chime(at: number, freqs: number[], vol: number, step = 0.06, dur = 0.36, type: OscillatorType = 'triangle', cutoff = 3400): void {
  freqs.forEach((f, i) => bell(at + i * step, f, dur, vol, type, cutoff));
}

export type MoveSound =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'premove'
  | 'illegal'
  | 'end'
  | 'start'
  | 'cardSelect'
  | 'tacticHit'
  | 'cardAttack'
  | 'cardMate'
  | 'cardDefense';

export function playSound(kind: MoveSound, enabled = true): void {
  if (!enabled || !ctx || !master || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.006;
  switch (kind) {
    case 'move':
      knock(t, 0.52, 1420, 1.0, 0.95);
      break;
    case 'capture':
      knock(t, 0.72, 2350, 1.25, 1.15);
      knock(t + 0.026, 0.44, 1020, 0.95, 0.75);
      break;
    case 'castle':
      knock(t, 0.48, 1480, 0.95);
      knock(t + 0.095, 0.46, 1260, 0.9);
      break;
    case 'check':
      knock(t, 0.58, 1650, 1.05);
      chime(t + 0.018, [880, 1318.5], 0.085, 0.045, 0.34, 'triangle', 4000);
      break;
    case 'promote':
      knock(t, 0.52, 1520);
      chime(t + 0.03, [587.3, 880, 1174.7, 1760], 0.075, 0.055, 0.42, 'triangle', 4800);
      break;
    case 'premove':
      knock(t, 0.24, 2650, 0.28, 0.9);
      break;
    case 'illegal':
      chime(t, [220, 185], 0.06, 0.075, 0.16, 'triangle', 900);
      break;
    case 'end':
      chime(t, [523.25, 659.25, 783.99, 1046.5], 0.085, 0.085, 0.68, 'triangle', 3600);
      break;
    case 'start':
      chime(t, [523.25, 783.99], 0.055, 0.065, 0.32, 'sine', 2800);
      break;
    case 'cardSelect':
      bell(t, 1046.5 * jitter(0.02), 0.11, 0.055, 'sine', 2600);
      break;
    case 'cardAttack':
      // Acorde luminoso de harpa dourada (D5 -> A5 -> D6 -> F#6)
      chime(t, [587.33, 880, 1174.66, 1479.98], 0.08, 0.052, 0.44, 'triangle', 4200);
      break;
    case 'cardMate':
      // Acorde majestoso para Mate em N
      bell(t, 293.66, 0.65, 0.09, 'triangle', 1400);
      chime(t + 0.02, [587.33, 880, 1174.66, 1760], 0.085, 0.06, 0.58, 'triangle', 4600);
      break;
    case 'cardDefense':
      // Tensão grave e suave (sem onda quadrada estridente)
      bell(t, 246.94, 0.24, 0.085, 'sawtooth', 620);
      bell(t + 0.13, 196.0, 0.36, 0.085, 'sawtooth', 520);
      break;
    case 'tacticHit':
      // Fanfarra cristalina curta e recompensadora ao executar uma tática acesa
      bell(t, 523.25, 0.38, 0.09, 'triangle', 3600);
      chime(t + 0.03, [659.25, 783.99, 1046.5, 1567.98], 0.09, 0.048, 0.48, 'triangle', 5200);
      break;
  }
}
