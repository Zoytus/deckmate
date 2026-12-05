/**
 * Deck de cartas: todas as cartas de tática sempre à vista; as que valem na posição acendem
 * (dourado = sua tática, vermelho = ameaça do adversário). Som curto quando uma carta acende.
 */
import { CARDS, type TacticId } from '../tactics/cards';
import type { TacticReport } from '../tactics/analyze';
import { cardName, cardHint, t, getLang } from './i18n';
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

/** Cartas com arte pronta (pasta public/cards/<idioma>/<id>.jpg). As demais usam a moldura com o ícone. */
const ART = new Set<TacticId>(['mate', 'backRankMate', 'fork', 'pin', 'skewer', 'discoveredAttack', 'discoveredCheck', 'doubleCheck', 'trappedPiece', 'removeDefender']);
const FRAME: TacticId = 'fork';
const img = (id: TacticId) => `${import.meta.env.BASE_URL}cards/${getLang()}/${id}.jpg`;

/** HTML da face da carta (usado no deck e no painel). */
export function cardFace(id: TacticId, mateIn?: number | null): string {
  const num = id === 'mate' && mateIn ? `<span class="cf-num">${mateIn}</span>` : '';
  if (ART.has(id)) return `<div class="cf"><img class="cf-img" src="${img(id)}" alt="" draggable="false">${num}<i class="cf-shine"></i></div>`;
  const name = cardName(id).toUpperCase();
  return `<div class="cf"><img class="cf-img" src="${img(FRAME)}" alt="" draggable="false"><div class="cf-win"><div class="cf-art">${cardArt(id)}</div></div>` +
    `<div class="cf-plate"><span style="font-size:${Math.min(7.4, 60 / name.length).toFixed(2)}cqw">${name}</span></div>${num}<i class="cf-shine"></i></div>`;
}

const CSS = `
.cf { position: relative; width: 100%; aspect-ratio: 448 / 600; border-radius: 6% / 4.5%; overflow: hidden; container-type: inline-size; background: #11161c; }
.cf-img { position: absolute; inset: 0; width: 100%; height: 100%; display: block; user-select: none; }
.cf-win { position: absolute; left: 19.5%; right: 19.5%; top: 13.5%; bottom: 27.5%; border-radius: 50% 50% 3% 3% / 22% 22% 2% 2%;
  background: radial-gradient(70% 55% at 50% 45%, #2d4466 0%, #16243a 55%, #0b1220 100%); display: flex; align-items: center; justify-content: center;
  box-shadow: inset 0 0 6cqw rgba(0,0,0,.8); }
.cf-art { width: 92%; aspect-ratio: 1; filter: drop-shadow(0 0 2cqw rgba(255,190,80,.9)) drop-shadow(0 0 5cqw rgba(255,150,40,.6)); color: #ffd27a; }
.cf-art svg { width: 100%; height: 100%; display: block; overflow: visible; }
.cf-art svg * { stroke: #ffd98a !important; }
.cf-plate { position: absolute; left: 25%; right: 25%; top: 77.6%; height: 8.8%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(180deg, #5d5a57, #3f3d3c 60%, #4a4744); border-radius: 1cqw; }
.cf-plate span { font: 700 7.4cqw/1 Georgia, "Times New Roman", serif; letter-spacing: .4cqw; color: #f3e6c8; white-space: nowrap;
  text-shadow: 0 .4cqw 0 #1b1410, 0 0 2cqw rgba(255,200,120,.35); transform-origin: center; }
.cf-num { position: absolute; right: 9%; top: 6%; width: 22%; aspect-ratio: 1; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  font: 800 13cqw/1 Georgia, serif; color: #2a1a05; background: radial-gradient(circle at 35% 30%, #fff3c4, #f0b93a 55%, #9a6410); box-shadow: 0 0 4cqw rgba(255,190,60,.9); }
.cf-shine { position: absolute; inset: -40%; background: linear-gradient(115deg, transparent 42%, rgba(255,255,255,.35) 50%, transparent 58%);
  transform: translateX(-70%); pointer-events: none; opacity: 0; }

.deck { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 6px 8px; height: 100%; }
.dk { position: relative; height: 100%; aspect-ratio: 448 / 600; justify-self: center; max-width: 100%; border-radius: 7px; cursor: default;
  transition: transform .25s, filter .35s, box-shadow .35s; filter: grayscale(.75) brightness(.55); }
.dk .cf { height: 100%; width: auto; border-radius: 7px; }
.dk .sd { position: absolute; left: 50%; bottom: -3px; transform: translateX(-50%); font: 700 8.5px/1 "Segoe UI", sans-serif; letter-spacing: .5px;
  text-transform: uppercase; padding: 2px 5px; border-radius: 6px; white-space: nowrap; display: none; z-index: 2; }
.dk.on { filter: none; cursor: pointer; animation: dkIn .55s cubic-bezier(.2,.9,.3,1.3) both; z-index: 1; }
.dk.on .sd { display: block; }
.dk.on:hover { transform: translateY(-3px) scale(1.06); z-index: 3; }
.dk.on .cf-shine { opacity: 1; animation: dkShine 2.8s ease-in-out .3s infinite; }
.dk.attack { box-shadow: 0 0 0 2px #ffd25a, 0 0 16px 3px rgba(255,190,50,.75); }
.dk.attack .sd { background: #ffd25a; color: #2a1d05; }
.dk.defense { box-shadow: 0 0 0 2px #ff5a4e, 0 0 16px 3px rgba(255,70,60,.75); }
.dk.defense .sd { background: #ff5a4e; color: #2a0806; }
.dk.both { box-shadow: 0 0 0 2px #ffd25a, 0 0 0 4px #ff5a4e, 0 0 18px 4px rgba(255,140,60,.75); }
.dk.both .sd { background: linear-gradient(90deg, #ffd25a 50%, #ff5a4e 50%); color: #2a1305; }
.dk.on.weak { filter: brightness(.8) saturate(.8); }
.dk.on.weak.attack { box-shadow: 0 0 0 1.5px rgba(255,210,90,.75), 0 0 8px rgba(255,190,50,.35); }
.dk.on.weak.defense { box-shadow: 0 0 0 1.5px rgba(255,90,78,.75), 0 0 8px rgba(255,70,60,.35); }
.dk.on.weak .cf-shine { animation: none; opacity: 0; }
.dk.sel { outline: 2px solid #fff; outline-offset: 2px; }
@keyframes dkIn { 0% { transform: rotateY(90deg) scale(.9); } 100% { transform: rotateY(0) scale(1); } }
@keyframes dkShine { 0% { transform: translateX(-70%); } 55%, 100% { transform: translateX(70%); } }
@media (max-width: 820px) {
  .deck { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: auto; grid-auto-rows: 104px; overflow-x: auto; height: auto; padding: 6px 4px 8px; scrollbar-width: thin; }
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
      el.innerHTML = `<div class="face"></div><div class="sd"></div>`;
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
      const mate = mine.find((a) => a.report?.mateIn)?.report?.mateIn ?? null;
      const faceKey = getLang() + (mate ?? '');
      const face = el.querySelector('.face') as HTMLElement;
      if (face.dataset.k !== faceKey) { face.dataset.k = faceKey; face.innerHTML = cardFace(c.id, mate); }
      el.setAttribute('aria-label', cardName(c.id, mate));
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
