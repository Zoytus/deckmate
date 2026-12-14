/**
 * Face das cartas, efeito foil 3D interativo, aviso sonoro ao acender cartas
 * e o modal interativo do Baralho Tático (galeria completa das 14 cartas + inspetor detalhado).
 */
import { CARDS, type TacticId } from '../tactics/cards';
import type { TacticReport } from '../tactics/analyze';
import { cardName, cardHint, t, getLang } from './i18n';
import { cardArt } from './cardArt';
import { playSound } from './sounds';
import { TACTIC_META, rarityLabel, type Progression } from './progression';

export interface ActiveCard {
  id: TacticId;
  side: 'attack' | 'defense';
  report?: TacticReport;
  theme: { key: string; targets: string[] };
  kind: 'tactic' | 'state';
}

const ART = new Set<TacticId>([
  'mate', 'backRankMate', 'fork', 'pin', 'skewer',
  'discoveredAttack', 'discoveredCheck', 'doubleCheck',
  'trappedPiece', 'removeDefender', 'deflection',
  'attraction', 'promotion', 'tactic',
]);
const FRAME: TacticId = 'fork';
const img = (id: TacticId) => `${import.meta.env.BASE_URL}cards/${getLang()}/${id}.jpg`;

/** HTML da face da carta (usado no palco de cartas ativas e no Baralho Tático). */
export function cardFace(id: TacticId, mateIn?: number | null): string {
  const num = id === 'mate' && mateIn ? `<span class="cf-num">${mateIn}</span>` : '';
  if (ART.has(id)) {
    return `<div class="cf"><img class="cf-img" src="${img(id)}" alt="" draggable="false" loading="eager">${num}<i class="cf-glare"></i><i class="cf-shine"></i></div>`;
  }
  const name = cardName(id).toUpperCase();
  return `<div class="cf"><img class="cf-img" src="${img(FRAME)}" alt="" draggable="false"><div class="cf-win"><div class="cf-art">${cardArt(id)}</div></div>` +
    `<div class="cf-plate"><span style="font-size:${Math.min(7.4, 60 / name.length).toFixed(2)}cqw">${name}</span></div>${num}<i class="cf-glare"></i><i class="cf-shine"></i></div>`;
}

/** Inclinação 3D suave + reflexo especular foil seguindo o ponteiro. */
export function attachCardTilt(el: HTMLElement, maxDeg = 10): void {
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const ry = ((px - 0.5) * 2 * maxDeg).toFixed(2);
    const rx = ((0.5 - py) * 2 * maxDeg).toFixed(2);
    el.style.setProperty('--rx', `${rx}deg`);
    el.style.setProperty('--ry', `${ry}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    el.classList.add('tilting');
  });
  const reset = () => {
    el.classList.remove('tilting');
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
    el.style.removeProperty('--mx');
    el.style.removeProperty('--my');
  };
  el.addEventListener('pointerleave', reset);
  el.addEventListener('pointercancel', reset);
}

const CSS = `
.cf {
  position: relative; width: 100%; aspect-ratio: 448 / 600;
  border-radius: 7% / 5.2%; overflow: hidden; container-type: inline-size;
  background: #10151c;
}
.cf-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; }
.cf-win {
  position: absolute; left: 19.5%; right: 19.5%; top: 13.5%; bottom: 27.5%;
  border-radius: 50% 50% 3% 3% / 22% 22% 2% 2%;
  background: radial-gradient(70% 55% at 50% 45%, #2d4466 0%, #16243a 55%, #0b1220 100%);
  display: flex; align-items: center; justify-content: center; box-shadow: inset 0 0 6cqw rgba(0,0,0,.8);
}
.cf-art { width: 92%; aspect-ratio: 1; filter: drop-shadow(0 0 2cqw rgba(255,190,80,.9)) drop-shadow(0 0 5cqw rgba(255,150,40,.6)); color: #ffd27a; }
.cf-art svg { width: 100%; height: 100%; display: block; overflow: visible; }
.cf-art svg * { stroke: #ffd98a !important; }
.cf-plate {
  position: absolute; left: 25%; right: 25%; top: 77.6%; height: 8.8%;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(180deg, #5d5a57, #3f3d3c 60%, #4a4744); border-radius: 1cqw;
}
.cf-plate span {
  font: 700 7.4cqw/1 Georgia, "Times New Roman", serif; letter-spacing: .4cqw;
  color: #f3e6c8; white-space: nowrap; text-shadow: 0 .4cqw 0 #1b1410, 0 0 2cqw rgba(255,200,120,.35);
}
.cf-num {
  position: absolute; right: 8%; top: 5.5%; width: 23%; aspect-ratio: 1; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font: 800 13.5cqw/1 Georgia, serif; color: #261603;
  background: radial-gradient(circle at 32% 28%, #fff6d1, #f3bd3b 55%, #9d6510);
  box-shadow: 0 0 0 1.2cqw rgba(255,244,196,.7), 0 0 6cqw rgba(255,190,60,.95);
  z-index: 3;
}
.cf-glare {
  position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .2s ease;
  background: radial-gradient(circle at var(--mx, 50%) var(--my, 50%), rgba(255, 246, 208, .4) 0%, rgba(255, 208, 108, .14) 32%, transparent 66%);
  mix-blend-mode: screen;
}
.cf-shine {
  position: absolute; inset: -45%; pointer-events: none; opacity: 0;
  background: linear-gradient(115deg, transparent 39%, rgba(255, 246, 206, .46) 50%, transparent 61%);
  transform: translateX(-75%);
}
@keyframes dkShine {
  0% { transform: translateX(-75%); }
  52%, 100% { transform: translateX(75%); }
}
`;

let cssAdded = false;
function ensureCss(): void {
  if (cssAdded) return;
  cssAdded = true;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
}

/**
 * Gerencia o som das cartas ativas e o modal interativo do Baralho Tático (14 cartas + detalhes).
 */
export class DeckCompendium {
  private lastKey = '';
  private activeIds = new Set<TacticId>();
  private selectedId: TacticId = 'fork';
  sound = localStorage.getItem('deckmate-som') !== '0';

  constructor(
    private gridEl: HTMLElement,
    private detailEl: HTMLElement,
    private prog: Progression,
  ) {
    ensureCss();
  }

  setSound(on: boolean): void {
    this.sound = on;
    localStorage.setItem('deckmate-som', on ? '1' : '0');
  }

  /** Atualiza quais cartas estão ativas agora (para tocar o som ao acender e marcar no baralho). */
  update(active: ActiveCard[]): void {
    this.activeIds = new Set(active.map((a) => a.id));
    const key = active.map((a) => a.id + a.side).sort().join('|');
    const prevParts = new Set(this.lastKey ? this.lastKey.split('|') : []);
    const newOnes = active.filter((a) => a.kind === 'tactic' && !prevParts.has(a.id + a.side));
    if (key !== this.lastKey && newOnes.length) {
      const hasMate = newOnes.some((a) => a.side === 'attack' && (a.id === 'mate' || a.id === 'backRankMate'));
      const hasAtk = newOnes.some((a) => a.side === 'attack');
      const hasDef = newOnes.some((a) => a.side === 'defense');
      if (hasMate) playSound('cardMate', this.sound);
      else if (hasAtk) playSound('cardAttack', this.sound);
      if (hasDef) {
        if (hasAtk) window.setTimeout(() => playSound('cardDefense', this.sound), 280);
        else playSound('cardDefense', this.sound);
      }
    }
    this.lastKey = key;
  }

  /** Abre/renderiza a galeria das 14 cartas e o painel detalhado da carta escolhida. */
  render(focusId?: TacticId): void {
    if (focusId) this.selectedId = focusId;
    this.gridEl.innerHTML = '';

    for (const c of CARDS) {
      const meta = TACTIC_META[c.id];
      const count = this.prog.countOf(c.id);
      const isLive = this.activeIds.has(c.id);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `comp-card rarity-${meta.rarity}${count > 0 ? ' unlocked' : ''}${isLive ? ' live' : ''}${c.id === this.selectedId ? ' sel' : ''}`;
      item.dataset.id = c.id;
      item.innerHTML =
        `<div class="comp-face">${cardFace(c.id)}</div>` +
        `<div class="comp-meta">` +
          `<span class="comp-pts">+${meta.points}</span>` +
          (count > 0 ? `<span class="comp-cnt" title="${count} ${t('executedTimes')}">&#10003; ${count}</span>` : `<span class="comp-lock">&#9675;</span>`) +
        `</div>`;
      item.onclick = () => {
        playSound('cardSelect', this.sound);
        this.selectedId = c.id;
        this.render();
      };
      this.gridEl.appendChild(item);
    }

    this.renderDetail();
  }

  step(delta: number): void {
    const idx = CARDS.findIndex((c) => c.id === this.selectedId);
    const next = (idx + delta + CARDS.length) % CARDS.length;
    playSound('cardSelect', this.sound);
    this.selectedId = CARDS[next].id;
    this.render();
    this.gridEl.querySelector(`[data-id="${this.selectedId}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  private renderDetail(): void {
    const id = this.selectedId;
    const meta = TACTIC_META[id];
    const count = this.prog.countOf(id);
    const en = getLang() === 'en';
    const isLive = this.activeIds.has(id);
    const idx = CARDS.findIndex((c) => c.id === id);

    const recordText = count === 0
      ? t('notExecutedYet')
      : count === 1
        ? t('executedOnce')
        : `${count} ${t('executedTimes')}`;

    this.detailEl.innerHTML = `
      <div class="cd-top">
        <div class="cd-art rarity-${meta.rarity}${isLive ? ' live' : ''}">${cardFace(id)}</div>
        <div class="cd-head">
          <div class="cd-badges">
            <span class="r-badge rarity-${meta.rarity}">${rarityLabel(meta.rarity)}</span>
            <span class="pts-badge">+${meta.points} pts</span>
            ${isLive ? `<span class="live-badge">${t('yourTactic')}</span>` : ''}
          </div>
          <h3 class="cd-name">${cardName(id)}</h3>
          <p class="cd-desc">${cardHint(id)}</p>
          <div class="cd-stat ${count > 0 ? 'done' : ''}">
            <span class="cd-stat-lbl">${t('yourStats')}</span>
            <span class="cd-stat-val">${count > 0 ? '★ ' : ''}${recordText}</span>
          </div>
        </div>
      </div>
      <div class="cd-blocks">
        <div class="cd-block">
          <div class="cd-blbl">${t('howToSpot')}</div>
          <div class="cd-btxt">${en ? meta.howToSpotEn : meta.howToSpotPt}</div>
        </div>
        <div class="cd-block">
          <div class="cd-blbl">${t('example')}</div>
          <div class="cd-btxt">${en ? meta.exampleEn : meta.examplePt}</div>
        </div>
      </div>
      <div class="cd-foot">
        <span class="cd-tip">${t('bonusTip')}</span>
        <div class="cd-nav">
          <button type="button" id="compPrev">&#9664; ${t('prevCard')}</button>
          <span class="cd-idx">${idx + 1} / ${CARDS.length}</span>
          <button type="button" id="compNext">${t('nextCard')} &#9654;</button>
        </div>
      </div>
    `;

    const artEl = this.detailEl.querySelector<HTMLElement>('.cd-art');
    if (artEl) attachCardTilt(artEl, 12);
    const prevBtn = this.detailEl.querySelector<HTMLButtonElement>('#compPrev');
    const nextBtn = this.detailEl.querySelector<HTMLButtonElement>('#compNext');
    if (prevBtn) prevBtn.onclick = () => this.step(-1);
    if (nextBtn) nextBtn.onclick = () => this.step(1);
  }
}
