/**
 * Relógio de xadrez com incremento (Fischer). Modos no padrão dos sites de xadrez:
 * Bullet, Blitz e Rápida. O relógio começa depois do primeiro lance das brancas.
 */
export type Side = 'w' | 'b';

export interface TimeControl { id: string; label: string; group: string; base: number; inc: number }

export const TIME_CONTROLS: TimeControl[] = [
  { id: 'none', label: 'Sem relógio', group: '', base: 0, inc: 0 },
  { id: '1+0', label: '1 min', group: 'Bullet', base: 60, inc: 0 },
  { id: '1+1', label: '1 | 1', group: 'Bullet', base: 60, inc: 1 },
  { id: '2+1', label: '2 | 1', group: 'Bullet', base: 120, inc: 1 },
  { id: '3+0', label: '3 min', group: 'Blitz', base: 180, inc: 0 },
  { id: '3+2', label: '3 | 2', group: 'Blitz', base: 180, inc: 2 },
  { id: '5+0', label: '5 min', group: 'Blitz', base: 300, inc: 0 },
  { id: '10+0', label: '10 min', group: 'Rápida', base: 600, inc: 0 },
  { id: '15+10', label: '15 | 10', group: 'Rápida', base: 900, inc: 10 },
  { id: '30+0', label: '30 min', group: 'Rápida', base: 1800, inc: 0 },
];

export const tcById = (id: string): TimeControl => TIME_CONTROLS.find((t) => t.id === id) ?? TIME_CONTROLS[0];

export class ChessClock {
  tc: TimeControl = TIME_CONTROLS[0];
  private ms: Record<Side, number> = { w: 0, b: 0 };
  private running: Side | null = null;
  private since = 0;
  private timer = 0;

  constructor(private onTick: () => void, private onFlag: (side: Side) => void) {}

  get enabled(): boolean { return this.tc.base > 0; }
  get active(): Side | null { return this.running; }

  reset(tc: TimeControl): void {
    this.stop();
    this.tc = tc;
    this.ms = { w: tc.base * 1000, b: tc.base * 1000 };
    this.onTick();
  }

  left(side: Side): number {
    return this.running === side ? Math.max(0, this.ms[side] - (performance.now() - this.since)) : this.ms[side];
  }

  /** Define o tempo restante (usado na sincronização online). */
  set(side: Side, ms: number): void {
    if (this.running === side) this.since = performance.now();
    this.ms[side] = ms;
    this.onTick();
  }

  /** Um lance de `mover` terminou: soma o incremento e passa o relógio ao adversário. */
  moved(mover: Side, plyCount: number): void {
    if (!this.enabled) return;
    if (this.running === mover) this.ms[mover] = this.left(mover);
    if (this.running) this.ms[mover] += this.tc.inc * 1000;
    // Primeiro lance das brancas não conta tempo
    if (plyCount >= 1) this.start(mover === 'w' ? 'b' : 'w');
    this.onTick();
  }

  start(side: Side): void {
    if (!this.enabled) return;
    if (this.running && this.running !== side) this.ms[this.running] = this.left(this.running);
    this.running = side;
    this.since = performance.now();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (!this.running) return;
      if (this.left(this.running) <= 0) {
        const s = this.running;
        this.ms[s] = 0;
        this.stop();
        this.onFlag(s);
      }
      this.onTick();
    }, 100);
  }

  stop(): void {
    if (this.running) this.ms[this.running] = this.left(this.running);
    this.running = null;
    window.clearInterval(this.timer);
    this.onTick();
  }
}

export function fmtClock(ms: number): string {
  const s = ms / 1000;
  if (s < 10) return `0:0${Math.floor(s)}.${Math.floor((s * 10) % 10)}`;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}
