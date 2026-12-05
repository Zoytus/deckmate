/**
 * Deck de cartas: todas as cartas de tática sempre à vista; as que valem na posição acendem
 * (dourado = sua tática, vermelho = ameaça do adversário). Som curto quando uma carta acende.
 */
import { CARDS, type TacticId } from '../tactics/cards';
import type { TacticReport } from '../tactics/analyze';
import { cardName, cardHint, t } from './i18n';
import { cardArt } from './cardArt';

export interface ActiveCard {
  id: TacticId;
  side: 'attack' | 'defense';
  /** Linha da análise (só nas táticas encontradas pela busca). */
  report?: TacticReport;
  theme: { key: string; targets: string[] };
  /** 'state': situação já presente no tabuleiro (carta acende mais fraca). */
  kind: 'tactic' | 'state';
}

const CSS = `
.deck { display: grid; grid-template-columns: repeat(2, 1fr); grid-auto-rows: 1fr; gap: 8px; height: 100%; }
.dk { position: relative; border-radius: 10px; padding: 2px; background: linear-gradient(160deg, #3a434b, #232a30);
  color: #7d8a94; cursor: default; transition: transform .25s, filter .25s, opacity .25s; filter: saturate(.2); opacity: .55; min-height: 0; }
.dk .in { position: relative; height: 100%; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 2px; background: radial-gradient(120% 90% at 50% 20%, #2c353c 0%, #1b2024 70%); padding: 6px 4px; }
.dk .art { width: 56%; max-width: 64px; aspect-ratio: 1; }
.dk .art svg { width: 100%; height: 100%; display: block; overflow: visible; }
.dk .nm { font-weight: 700; font-size: 12.5px; color: #c9d2d8; text-align: center; line-height: 1.1; }
.dk .sd { font-size: 10px; letter-spacing: .6px; text-transform: uppercase; min-height: 12px; }
.dk.on { opacity: 1; filter: none; cursor: pointer; animation: dkIn .5s cubic-bezier(.2,.9,.3,1.3) both; }
.dk.on:hover { transform: translateY(-3px) scale(1.03); }
.dk.attack { background: linear-gradient(160deg, #ffe08a, #d79a1e 50%, #ffe7a3); color: #ffcf4a; box-shadow: 0 0 18px rgba(255,190,50,.55); }
.dk.attack .in { background: radial-gradient(120% 90% at 50% 20%, #4a3c17 0%, #221c0e 75%); }
.dk.defense { background: linear-gradient(160deg, #ff9a8a, #c42f2a 50%, #ff8f80); color: #ff5a4e; box-shadow: 0 0 18px rgba(255,70,60,.55); }
.dk.defense .in { background: radial-gradient(120% 90% at 50% 20%, #4a1d1b 0%, #220d0c 75%); }
.dk.both { background: linear-gradient(135deg, #ffd25a 0 50%, #ff5a4e 50% 100%); color: #ffcf4a; box-shadow: 0 0 18px rgba(255,140,60,.6); }
.dk.both .in { background: radial-gradient(120% 90% at 50% 20%, #45301a 0%, #221410 75%); }
.dk.on .nm { color: #fff; }
.dk.on .in::after { content: ''; position: absolute; inset: -40%; background: linear-gradient(115deg, transparent 40%, rgba(255,255,255,.28) 50%, transparent 60%);
  transform: translateX(-60%); animation: dkShine 2.8s ease-in-out .3s infinite; pointer-events: none; }
.dk.on.weak { box-shadow: 0 0 8px rgba(255,190,50,.28); filter: saturate(.75); }
.dk.on.weak.defense { box-shadow: 0 0 8px rgba(255,70,60,.3); }
.dk.on.weak .in::after { animation: none; display: none; }
.dk.sel { outline: 2px solid #fff; outline-offset: 2px; }
@keyframes dkIn { 0% { transform: rotateY(90deg) scale(.9); } 100% { transform: rotateY(0) scale(1); } }
@keyframes dkShine { 0% { transform: translateX(-60%); } 55%, 100% { transform: translateX(60%); } }
@media (max-width: 820px) {
  .deck { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: 74px; grid-auto-rows: auto; overflow-x: auto; height: auto; padding: 4px 2px 6px; scrollbar-width: thin; }
  .dk { height: 92px; }
  .dk .nm { font-size: 11px; }
  .dk.on { order: -1; }
}
`;

let audio: AudioContext | null = null;
function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number): void {
  if (!audio) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(audio.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export class Deck {
  private els = new Map<TacticId, HTMLDivElement>();
  private active: ActiveCard[] = [];
  private lastKey = '';
  sound = localStorage.getItem('deckmate-som') !== '0';

  constructor(root: HTMLElement, private onUse: (c: ActiveCard) => void) {
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    root.classList.add('deck');
    for (const c of CARDS) {
      const el = document.createElement('div');
      el.className = 'dk';
      el.dataset.id = c.id;
      el.title = `${c.name}: ${c.hint}`;
      el.innerHTML = `<div class="in"><div class="art">${cardArt(c.id)}</div><div class="nm"></div><div class="sd"></div></div>`;
      el.onclick = () => {
        const mine = this.active.filter((x) => x.id === c.id);
        const a = mine.find((x) => x.kind === 'tactic' && x.side === 'attack') ?? mine.find((x) => x.kind === 'tactic') ?? mine[0];
        if (a) this.onUse(a);
      };
      root.appendChild(el);
      this.els.set(c.id, el);
    }
    this.paint();
    // O navegador só libera áudio depois de um gesto do usuário
    const unlock = () => {
      if (!audio) { try { audio = new AudioContext(); } catch { audio = null; } }
      void audio?.resume();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
  }

  setSound(on: boolean): void {
    this.sound = on;
    localStorage.setItem('deckmate-som', on ? '1' : '0');
  }

  /** Acende as cartas ativas. `mateIn` muda o nome da carta de mate. */
  update(active: ActiveCard[]): void {
    this.active = active;
    const key = active.map((a) => a.id + a.side).sort().join('|');
    // Som só para táticas da análise (situações na posição acendem em silêncio)
    const newOnes = active.filter((a) => a.kind === 'tactic' && !this.lastKey.split('|').includes(a.id + a.side));
    this.paint();
    if (key !== this.lastKey && newOnes.length) this.chime(newOnes.some((a) => a.side === 'attack'), newOnes.some((a) => a.side === 'defense'));
    this.lastKey = key;
  }

  /** Redesenha nomes e estados (também ao trocar o idioma). */
  paint(): void {
    for (const c of CARDS) {
      const el = this.els.get(c.id)!;
      const mine = this.active.filter((a) => a.id === c.id);
      const sides = new Set(mine.map((a) => a.side));
      const weak = mine.length > 0 && mine.every((a) => a.kind === 'state');
      let want = sides.size === 2 ? 'dk on both' : sides.has('attack') ? 'dk on attack' : sides.has('defense') ? 'dk on defense' : 'dk';
      if (weak) want += ' weak';
      const sel = el.classList.contains('sel');
      if (el.className.replace(' sel', '') !== want) el.className = want + (sel ? ' sel' : '');
      const sd = el.querySelector('.sd') as HTMLElement;
      sd.textContent = !mine.length ? '' : weak ? t('onBoard') : sides.size === 2 ? t('both') : sides.has('attack') ? t('yourTactic') : t('threat');
      const mate = mine.find((a) => a.report?.mateIn);
      (el.querySelector('.nm') as HTMLElement).textContent = cardName(c.id, mate?.report?.mateIn);
      el.title = `${cardName(c.id)}: ${cardHint(c.id)}`;
    }
  }

  select(id: TacticId | null): void {
    for (const [cid, el] of this.els) el.classList.toggle('sel', cid === id);
  }

  private chime(attack: boolean, defense: boolean): void {
    if (!this.sound || !audio || audio.state !== 'running') return;
    const t = audio.currentTime + 0.02;
    if (attack) {
      tone(660, t, 0.18, 'triangle', 0.12);
      tone(990, t + 0.07, 0.2, 'triangle', 0.11);
      tone(1320, t + 0.14, 0.32, 'sine', 0.09);
    }
    if (defense) {
      const d = attack ? 0.32 : 0;
      tone(330, t + d, 0.16, 'square', 0.05);
      tone(247, t + d + 0.14, 0.26, 'square', 0.05);
    }
  }
}
