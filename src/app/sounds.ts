/**
 * Sons de lance sintetizados (Web Audio): batida de peça de madeira no tabuleiro.
 * Lance, captura, xeque, roque, promoção, premove, lance inválido e fim de jogo.
 */
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function unlock(): void {
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { ctx = null; return; }
    // Ruído branco curto, base do "toc" da madeira
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  void ctx.resume();
}
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

/** Batida de madeira: ruído filtrado + corpo grave curto. */
function knock(at: number, vol: number, tone: number, body = 1): void {
  if (!ctx || !noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = tone;
  bp.Q.value = 2.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0008, at + 0.07);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(at, Math.random() * 0.1);
  src.stop(at + 0.09);
  // Corpo: seno grave com queda rápida de afinação
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(tone / 7, at);
  o.frequency.exponentialRampToValueAtTime(tone / 14, at + 0.08);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0, at);
  og.gain.linearRampToValueAtTime(vol * 0.9 * body, at + 0.003);
  og.gain.exponentialRampToValueAtTime(0.0008, at + 0.11);
  o.connect(og).connect(ctx.destination);
  o.start(at);
  o.stop(at + 0.13);
}

function chime(at: number, freqs: number[], vol: number, step = 0.06, dur = 0.35, type: OscillatorType = 'triangle'): void {
  if (!ctx) return;
  freqs.forEach((f, i) => {
    const o = ctx!.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx!.createGain();
    const t = at + i * step;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(ctx!.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  });
}

export type MoveSound = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'premove' | 'illegal' | 'end' | 'start';

export function playSound(kind: MoveSound, enabled = true): void {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case 'move': knock(t, 0.55, 1500); break;
    case 'capture': knock(t, 0.75, 2300, 1.3); knock(t + 0.028, 0.45, 1100, 0.8); break;
    case 'castle': knock(t, 0.5, 1500); knock(t + 0.11, 0.5, 1300); break;
    case 'check': knock(t, 0.6, 1600); chime(t + 0.02, [988, 1319], 0.07, 0.05, 0.25, 'sine'); break;
    case 'promote': knock(t, 0.55, 1500); chime(t + 0.04, [784, 988, 1319], 0.06, 0.06, 0.3); break;
    case 'premove': knock(t, 0.25, 2600, 0.3); break;
    case 'illegal': chime(t, [196, 165], 0.06, 0.08, 0.16, 'square'); break;
    case 'end': chime(t, [523, 659, 784, 1047], 0.07, 0.09, 0.6); break;
    case 'start': chime(t, [659, 988], 0.05, 0.07, 0.3, 'sine'); break;
  }
}
