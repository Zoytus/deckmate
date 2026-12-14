import './style.css';
import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { Game, type PromotionPiece, type MoveRecord } from '../game/game';
import { EngineClient } from '../engine/client';
import type { BotLevel } from '../engine/engine.worker';
import { Board2D, type Target, type Effect, type FxIntensity } from '../board2d/Board2D';
import { pieceSvg } from '../board2d/pieces2d';
import type { AnalysisResult, TacticReport } from '../tactics/analyze';
import type { TacticId } from '../tactics/cards';
import { hangingSquares } from '../tactics/see';
import { DeckCompendium, cardFace, attachCardTilt, type ActiveCard } from './deck';
import { playSound, getVolume, setVolume, type MoveSound } from './sounds';
import { ChessClock, TIME_CONTROLS, tcById, fmtClock } from './clock';
import { staticThemes } from '../tactics/static';
import { getLang, setLang, cardName, cardHint, describeState, tacticExecutedLabel, t, type Lang } from './i18n';
import { OnlineRoom, newRoomCode, type Color, type NetMsg, type NetStatus } from '../net/online';
import { Progression, TACTIC_META, rankFor, type RewardBreakdown } from './progression';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $('status');
const statusTextEl = $('statusText');
const movesEl = $('moves');
const cardsEl = $('cards');
const oppEl = $<HTMLSelectElement>('opp');
const hintEl = $<HTMLSelectElement>('hint');
const promoEl = $('promo');
const toastEl = $('toast');
const toastTextEl = $('toastText');
const toastPtsEl = $('toastPts');
const toastSubEl = $('toastSub');
const gameOverEl = $('gameOver');
const activeCountEl = $('activeCount');
const scoreBoxEl = $('scoreBox');

const ENGINE_DEPTH = 4;
const lvlEl = $<HTMLSelectElement>('lvl');
lvlEl.value = localStorage.getItem('deckmate-nivel') ?? 'medium';
lvlEl.onchange = () => localStorage.setItem('deckmate-nivel', lvlEl.value);

const prog = new Progression();
let game = new Game();
const engine = new EngineClient();
let busy = false;
let thinking = false;
let analysis: AnalysisResult | null = null;
let analysisFen = '';
let analysisSeq = 0;
let gameOverDismissed = false;
let toastTimer = 0;
let peekedFen = '';
let peekTimer = 0;

/** Lances iniciais das táticas de ataque ativas na posição atual (para pontuar e celebrar). */
let activeAttackMoves = new Map<string, { id: TacticId; mateIn?: number | null }>();

// ------------------------------------------------------------ online
let room: OnlineRoom | null = null;
let myColor: Color = 'w';
let hostColor: Color = 'w';
const online = () => oppEl.value === 'online';

const cpuSide = (): 'w' | 'b' | null => (oppEl.value === 'cpu-b' ? 'b' : oppEl.value === 'cpu-w' ? 'w' : null);
const viewerColor = (): 'w' | 'b' => {
  if (online()) return myColor;
  const cpu = cpuSide();
  if (cpu) return cpu === 'w' ? 'b' : 'w';
  return game.turn();
};
const humanTurn = () => {
  if (game.status().over) return false;
  if (online()) return !!room?.connected && game.turn() === myColor;
  return game.turn() !== cpuSide();
};

// ------------------------------------------------------------ premove
const premoveMode = () => {
  if (game.status().over || viewPly !== null) return false;
  if (online()) return !!room?.connected && game.turn() !== myColor;
  const cpu = cpuSide();
  return !!cpu && game.turn() === cpu;
};
let premove: { from: string; to: string } | null = null;

function premoveTargets(from: string): Target[] {
  const me = viewerColor();
  const p = game.fen().split(' ');
  p[1] = me;
  p[3] = '-';
  const out = new Map<string, boolean>();
  try {
    const c = new Chess(p.join(' '), { skipValidation: true });
    const pc = c.get(from as Square);
    if (!pc || pc.color !== me) return [];
    for (const m of c.moves({ square: from as Square, verbose: true })) out.set(m.to, !!m.captured);
    if (pc.type === 'p') {
      const f = from.charCodeAt(0);
      const r = Number(from[1]) + (me === 'w' ? 1 : -1);
      for (const df of [-1, 1]) {
        const sq = String.fromCharCode(f + df) + r;
        if (r >= 1 && r <= 8 && f + df >= 97 && f + df <= 104 && c.get(sq as Square)?.color !== me) out.set(sq, !!c.get(sq as Square));
      }
    }
  } catch { return []; }
  return [...out].map(([to, capture]) => ({ to, capture }));
}

function setPremove(p: { from: string; to: string } | null): void {
  premove = p;
  board.setPremove(p ? p.from : null, p ? p.to : null);
}

async function tryPremove(): Promise<void> {
  if (!premove || !humanTurn() || busy) return;
  const { from, to } = premove;
  setPremove(null);
  const rec = game.legalMoves(from as Square).some((m) => m.to === to) ? game.move(from as Square, to as Square, 'q') : null;
  if (rec) await playedMove(rec, true);
}

const board = new Board2D($('board'), {
  canSelect(sq) {
    if (viewPly !== null) { goLive(); return false; }
    if (premoveMode()) {
      const p = new Chess(game.fen()).get(sq as Square);
      if (premove) setPremove(null);
      return !!p && p.color === viewerColor();
    }
    if (busy || !humanTurn()) return false;
    const ok = game.legalMoves(sq as Square).length > 0;
    if (ok) revealTacticAt(sq);
    return ok;
  },
  targets(from): Target[] {
    if (premoveMode()) return premoveTargets(from);
    const seen = new Map<string, boolean>();
    for (const m of game.legalMoves(from as Square)) seen.set(m.to, !!m.captured);
    return [...seen].map(([to, capture]) => ({ to, capture }));
  },
  onUserMove(from, to, dropped) {
    if (premoveMode()) {
      setPremove({ from, to });
      if (dropped) void board.setPosition(game.fen());
      playSound('premove', deck.sound);
      return;
    }
    void userMove(from as Square, to as Square, dropped);
  },
  onCancel() {
    if (premove) setPremove(null);
  },
});

const fxModeEl = $<HTMLSelectElement>('fxMode');
const savedFx: FxIntensity = localStorage.getItem('deckmate-fx') === 'subtle' ? 'subtle' : 'full';
fxModeEl.value = savedFx;
board.setIntensity(savedFx);
fxModeEl.onchange = () => {
  const v = (fxModeEl.value === 'subtle' ? 'subtle' : 'full') as FxIntensity;
  localStorage.setItem('deckmate-fx', v);
  board.setIntensity(v);
};

// ------------------------------------------------------------ gamificação / HUD de pontuação

function paintScoreHud(pulse = false): void {
  const { current, next, progress } = rankFor(prog.profile.xp);
  const en = getLang() === 'en';
  $('rankIco').textContent = current.icon;
  $('rankName').textContent = en ? current.en : current.pt;
  $('rankXp').textContent = next
    ? `${prog.profile.xp.toLocaleString()} / ${next.minXp.toLocaleString()} XP`
    : `${prog.profile.xp.toLocaleString()} XP · MAX`;
  $('xpFill').style.width = `${Math.round(progress * 100)}%`;

  $('matchPtsVal').textContent = prog.match.points > 0 ? `+${prog.match.points}` : '0';
  $('matchCountVal').textContent = String(prog.match.executed);
  const unlocked = prog.unlockedCount();
  $('collVal').textContent = `${unlocked}/14`;
  $('deckMasteryPill').textContent = `${unlocked}/14`;
  $('deckModalMastery').textContent = `${unlocked} / 14 ${t('mastered')}`;

  const streakEl = $('streakPill');
  if (prog.match.streak >= 2) {
    streakEl.textContent = `🔥 ${prog.match.streak}×`;
    streakEl.style.display = '';
  } else {
    streakEl.style.display = 'none';
  }

  if (pulse) {
    scoreBoxEl.classList.remove('pop');
    void scoreBoxEl.offsetWidth;
    scoreBoxEl.classList.add('pop');
    window.setTimeout(() => scoreBoxEl.classList.remove('pop'), 900);
  }
}

function showRewardToast(id: TacticId, mateIn: number | null | undefined, r: RewardBreakdown): void {
  window.clearTimeout(toastTimer);
  toastTextEl.textContent = tacticExecutedLabel(id, mateIn);
  toastPtsEl.textContent = `+${r.total} pts`;
  const tags: string[] = [];
  if (r.advancedBonus) tags.push(t('bonusAdvanced'));
  else if (r.sharpEyeBonus) tags.push(t('bonusSharpEye'));
  if (r.streak >= 2) tags.push(`${t('bonusCombo')} ×${r.comboMult}`);
  if (r.firstDiscovery) tags.push(`★ ${t('bonusFirst')}`);
  if (r.leveledUp) tags.push(`👑 ${t('rankUp')}: ${getLang() === 'en' ? r.newRank.en : r.newRank.pt}!`);
  toastSubEl.textContent = tags.join(' · ');
  toastEl.classList.add('show');
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2700);
}

function choosePromotion(color: 'w' | 'b'): Promise<PromotionPiece> {
  const map: Record<PromotionPiece, string> = color === 'w'
    ? { q: 'Q', r: 'R', b: 'B', n: 'N' }
    : { q: 'q', r: 'r', b: 'b', n: 'n' };
  for (const b of promoEl.querySelectorAll<HTMLButtonElement>('button')) {
    const p = b.dataset.p as PromotionPiece;
    b.innerHTML = pieceSvg(map[p]);
  }
  promoEl.classList.add('show');
  return new Promise((resolve) => {
    for (const b of promoEl.querySelectorAll<HTMLButtonElement>('button')) {
      b.onclick = () => {
        promoEl.classList.remove('show');
        resolve(b.dataset.p as PromotionPiece);
      };
    }
  });
}

async function userMove(from: Square, to: Square, dropped: boolean): Promise<void> {
  if (busy) return;
  let promo: PromotionPiece = 'q';
  if (game.isPromotion(from, to)) {
    busy = true;
    promo = await choosePromotion(game.turn());
    busy = false;
  }
  const rec = game.move(from, to, promo);
  if (!rec) { void board.setPosition(game.fen(), true); return; }
  await playedMove(rec, !dropped);
}

async function playedMove(rec: MoveRecord, animate: boolean, remote = false, remoteMs?: number): Promise<void> {
  const uci4 = rec.uci.slice(0, 4);
  const movedByViewer = (!online() || rec.color === myColor) && (!cpuSide() || rec.color !== cpuSide());
  const hadAttackOpportunity = hintEl.value !== 'off' && movedByViewer && activeAttackMoves.size > 0;
  const hitTactic = hadAttackOpportunity
    ? (activeAttackMoves.get(rec.uci) ?? activeAttackMoves.get(uci4) ?? null)
    : null;
  const prevFenBeforeMove = game.history().length >= 2
    ? game.history()[game.history().length - 2].fenAfter
    : game.initialFen();
  const peeked = peekedFen === prevFenBeforeMove;

  let reward: RewardBreakdown | null = null;
  if (hitTactic) {
    reward = prog.recordTactic(hitTactic.id, {
      advancedMode: hintEl.value === 'advanced',
      peekedGhosts: peeked,
    });
  } else if (hadAttackOpportunity) {
    prog.missedOpportunity();
  }

  clock.moved(rec.color, game.history().length);
  if (remote && remoteMs !== undefined) clock.set(rec.color, remoteMs);
  if (game.status().over) clock.stop();
  if (online() && room) {
    if (!remote) room.send({ t: 'move', uci: rec.uci, n: game.history().length - 1, ms: clock.enabled ? Math.round(clock.left(rec.color)) : undefined });
    if (room.role === 'host') saveHostGame();
  }
  if (viewPly !== null) {
    viewPly = null;
    viewEl.style.display = 'none';
    const h = game.history();
    board.setPosition(h.length >= 2 ? h[h.length - 2].fenAfter : game.initialFen());
  }
  busy = true;
  stopGhost();
  board.setEffects([]);
  board.setTacticSquares([]);
  tacticStarts = new Map();
  activeAttackMoves = new Map();

  const anim = board.animateMove(
    {
      from: rec.from,
      to: rec.to,
      castle: rec.castle,
      enPassant: rec.enPassant,
      capture: !!rec.captured,
      check: rec.check,
      promotion: !!rec.promotion,
    },
    rec.fenAfter,
    animate,
  );
  const soundDelay = animate ? 140 : 0;
  window.setTimeout(() => {
    playMoveSound(rec);
    if (hitTactic && reward) {
      board.triggerBurst(rec.to, 'tactic');
      showRewardToast(hitTactic.id, hitTactic.mateIn, reward);
      paintScoreHud(true);
      window.setTimeout(() => playSound('tacticHit', deck.sound), 70);
    } else if (hadAttackOpportunity) {
      paintScoreHud(false);
    }
  }, soundDelay);

  await anim;
  busy = false;
  refresh(true);
  void runAnalysis();
  void maybeEngine();
  if (premove && humanTurn()) await tryPremove();
  else if (premove && !premoveMode()) setPremove(null);
}

function moveSoundOf(rec: MoveRecord): MoveSound {
  return rec.check ? 'check' : rec.promotion ? 'promote' : rec.castle ? 'castle' : rec.captured ? 'capture' : 'move';
}

function playMoveSound(rec: MoveRecord): void {
  playSound(moveSoundOf(rec), deck.sound);
  if (game.status().over && game.history().at(-1) === rec) window.setTimeout(() => playSound('end', deck.sound), 260);
}

async function maybeEngine(): Promise<void> {
  const side = cpuSide();
  if (!side || game.turn() !== side || game.status().over || thinking) return;
  thinking = true;
  refreshStatus();
  const fen = game.fen();
  const t0 = performance.now();
  const budget = clock.enabled ? Math.max(150, Math.min(3000, clock.left(side) / 40 + clock.tc.inc * 500)) : 3000;
  const res = await engine.analyse(game.initialFen(), game.uciHistory(), ENGINE_DEPTH, budget, lvlEl.value as BotLevel);
  const myCard = analysisFen === fen && !!cardsEl.querySelector('.card');
  const wait = Math.min(myCard ? 1600 : 300, budget) - (performance.now() - t0);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  thinking = false;
  if (game.fen() !== fen || !res.bestUci || game.status().over) { refresh(); return; }
  const rec = game.moveUci(res.bestUci);
  if (rec) await playedMove(rec, true);
}

function kingSquareInCheck(fen = game.fen()): string | null {
  const c = new Chess(fen);
  if (!c.inCheck()) return null;
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === c.turn()) return p.square;
  return null;
}

// ------------------------------------------------------------ barras de jogadores, peças capturadas e vantagem material

const START_COUNTS: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const MAT_VAL: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
const ORDER = ['q', 'r', 'b', 'n', 'p'] as const;

interface MaterialInfo {
  byWhite: string[][]; // grupos por tipo (ex: [['r'], ['n'], ['p','p','p']])
  byBlack: string[][];
  wMat: number;
  bMat: number;
  diff: number;
}

function capturedFromFen(fen: string): MaterialInfo {
  const present: Record<string, number> = {};
  for (const ch of fen.split(' ')[0]) {
    if (/[pnbrqPNBRQ]/.test(ch)) present[ch] = (present[ch] ?? 0) + 1;
  }
  const byWhite: string[][] = [];
  const byBlack: string[][] = [];
  let wMat = 0;
  let bMat = 0;
  for (const p of ORDER) {
    const P = p.toUpperCase();
    const wHas = present[P] ?? 0;
    const bHas = present[p] ?? 0;
    wMat += wHas * MAT_VAL[p];
    bMat += bHas * MAT_VAL[p];
    const capB = Math.max(0, START_COUNTS[p] - bHas);
    const capW = Math.max(0, START_COUNTS[p] - wHas);
    if (capB > 0) byWhite.push(Array(capB).fill(p));
    if (capW > 0) byBlack.push(Array(capW).fill(P));
  }
  return { byWhite, byBlack, wMat, bMat, diff: wMat - bMat };
}

function playerName(s: 'w' | 'b'): string {
  const color = s === 'w' ? t('white') : t('black');
  if (online()) return `${color} · ${s === myColor ? t('you') : t('friend')}`;
  const cpu = cpuSide();
  if (cpu) return `${color} · ${s === cpu ? t('computer') : t('you')}`;
  return color;
}

function paintPlayers(fen = game.fen()): void {
  const top: 'w' | 'b' = board.isFlipped() ? 'w' : 'b';
  const bot: 'w' | 'b' = top === 'w' ? 'b' : 'w';
  const mat = capturedFromFen(fen);
  const over = game.status().over;
  const turn = game.turn();

  const slots = [
    { side: top, bar: $('barTop'), dot: $('dotTop'), name: $('nameTop'), matWrap: $('matTop'), caps: $('capsTop'), adv: $('advTop'), clk: $('clkTop') },
    { side: bot, bar: $('barBot'), dot: $('dotBot'), name: $('nameBot'), matWrap: $('matBot'), caps: $('capsBot'), adv: $('advBot'), clk: $('clkBot') },
  ];

  for (const sl of slots) {
    sl.dot.className = 'pbar-dot ' + sl.side;
    sl.name.textContent = playerName(sl.side);
    sl.bar.classList.toggle('turn', !over && viewPly === null && turn === sl.side);

    const groups = sl.side === 'w' ? mat.byWhite : mat.byBlack;
    const myMat = sl.side === 'w' ? mat.wMat : mat.bMat;
    const oppMat = sl.side === 'w' ? mat.bMat : mat.wMat;
    const lead = sl.side === 'w' ? mat.diff : -mat.diff;

    const key = groups.map((g) => g.join('')).join('|') + '|' + getLang();
    if (sl.caps.dataset.k !== key) {
      sl.caps.dataset.k = key;
      const has = groups.length > 0;
      sl.caps.classList.toggle('has-pieces', has);
      if (has) {
        const pieceCls = sl.side === 'w' ? 'blk' : 'wht';
        sl.caps.innerHTML = groups
          .map((grp) => `<span class="cap-grp">${grp.map((c) => `<span class="cap-i ${pieceCls}">${pieceSvg(c)}</span>`).join('')}</span>`)
          .join('');
      } else {
        sl.caps.innerHTML = `<span class="cap-empty">${t('noCaptures')}</span>`;
      }
    }

    sl.matWrap.title = `${t('materialLabel')}: ${myMat} vs ${oppMat}` + (lead > 0 ? ` · ${t('advantageLabel')} +${lead}` : '');

    if (lead > 0) {
      sl.adv.textContent = `+${lead}`;
      sl.adv.style.display = '';
    } else {
      sl.adv.style.display = 'none';
    }

    sl.clk.classList.toggle('hidden', !clock.enabled);
    if (clock.enabled) {
      const left = clock.left(sl.side);
      (sl.clk.querySelector('.who') as HTMLElement).textContent = playerName(sl.side);
      (sl.clk.querySelector('.time') as HTMLElement).textContent = fmtClock(left);
      sl.clk.classList.toggle('on', clock.active === sl.side);
      sl.clk.classList.toggle('low', left < 20_000);
    }
  }
}

// ------------------------------------------------------------ consulta de lances anteriores
let viewPly: number | null = null;
const viewEl = $('viewing');

function showPly(k: number): void {
  const hist = game.history();
  k = Math.max(0, Math.min(k, hist.length));
  if (k === hist.length) { goLive(); return; }
  if (busy) return;
  const cur = viewPly ?? hist.length;
  if (k !== cur) playSound(moveSoundOf(hist[Math.max(k, cur) - 1]), deck.sound);
  viewPly = k;
  stopGhost();
  const fen = k === 0 ? game.initialFen() : hist[k - 1].fenAfter;
  board.setEffects([]);
  board.setHanging([]);
  board.setTacticSquares([]);
  void board.setPosition(fen, true);
  board.setLastMove(k ? hist[k - 1].from : null, k ? hist[k - 1].to : null);
  board.setCheck(kingSquareInCheck(fen), false);
  paintPlayers(fen);
  markMoves();
  viewEl.textContent = k === 0
    ? (getLang() === 'en' ? 'Viewing start position · back to game' : 'Vendo a posição inicial · voltar ao jogo')
    : (getLang() === 'en' ? `Viewing move ${Math.ceil(k / 2)}${k % 2 ? '.' : '...'} ${hist[k - 1].san} · back to game` : `Vendo o lance ${Math.ceil(k / 2)}${k % 2 ? '.' : '...'} ${hist[k - 1].san} · voltar ao jogo`);
  viewEl.style.display = 'block';
}

function goLive(): void {
  if (viewPly === null) return;
  const h = game.history();
  if (h.length) playSound(moveSoundOf(h[h.length - 1]), deck.sound);
  viewPly = null;
  viewEl.style.display = 'none';
  void board.setPosition(game.fen(), true);
  refresh();
}

function markMoves(): void {
  const cur = viewPly ?? game.history().length;
  for (const el of movesEl.querySelectorAll<HTMLElement>('[data-ply]')) el.classList.toggle('cur', Number(el.dataset.ply) === cur);
  movesEl.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

function localizeGameText(txt: string): string {
  if (!txt || getLang() !== 'en') return txt;
  return txt
    .replace('Xeque-mate · brancas vencem', 'Checkmate · White wins')
    .replace('Xeque-mate · pretas vencem', 'Checkmate · Black wins')
    .replace('Xeque', 'Check')
    .replace('Empate por afogamento', 'Draw by stalemate')
    .replace('Empate por repetição', 'Draw by repetition')
    .replace('Empate por material insuficiente', 'Draw by insufficient material')
    .replace('Empate', 'Draw')
    .replace('Tempo esgotado · brancas vencem', 'Time out · White wins')
    .replace('Tempo esgotado · pretas vencem', 'Time out · Black wins')
    .replace('Desistência · brancas vencem', 'Resignation · White wins')
    .replace('Desistência · pretas vencem', 'Resignation · Black wins');
}

function refreshStatus(): void {
  const st = game.status();
  const stText = localizeGameText(st.text);
  statusEl.classList.toggle('thinking', thinking);
  if (st.over) {
    statusTextEl.textContent = `${t('gameOver')}: ${stText} (${st.result})`;
    if (!gameOverDismissed) {
      $('goTitle').textContent = stText;
      $('goSub').textContent = `${t('gameOver')} · ${st.result}`;
      const sumEl = $('goSummary');
      if (prog.match.executed > 0) {
        sumEl.innerHTML =
          `<span class="go-chip">&#9889; +${prog.match.points} pts</span>` +
          `<span class="go-chip">${prog.match.executed} ${getLang() === 'en' ? 'tactics' : 'táticas'}</span>` +
          (prog.match.bestStreak >= 2 ? `<span class="go-chip">🔥 ${prog.match.bestStreak}×</span>` : '');
      } else {
        sumEl.innerHTML = '';
      }
      gameOverEl.classList.add('show');
    }
    return;
  }
  gameOverEl.classList.remove('show');
  let who = game.turn() === 'w' ? t('whiteTurn') : t('blackTurn');
  if (online() && room?.connected) who = game.turn() === myColor ? t('yourTurn') : t('friendTurn');
  else if (online()) who = t('waitingFriend');
  statusTextEl.textContent = `${who}${stText ? ' · ' + stText : ''}${thinking ? ' · ' + t('thinking') : ''}`;
}

function refresh(pulseCheck = false): void {
  const hist = game.history();
  if (viewPly !== null && viewPly >= hist.length) { viewPly = null; viewEl.style.display = 'none'; }
  if (viewPly === null) {
    const last = hist[hist.length - 1];
    board.setLastMove(last?.from ?? null, last?.to ?? null);
    board.setCheck(kingSquareInCheck(), pulseCheck);
    paintPlayers(game.fen());
  }
  refreshStatus();
  movesEl.innerHTML = '';
  if (!hist.length) {
    const emp = document.createElement('div');
    emp.className = 'empty-mv';
    emp.textContent = t('movesEmpty');
    movesEl.appendChild(emp);
  } else {
    for (let i = 0; i < hist.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'mv';
      row.innerHTML = '<span class="n"></span><span class="san"></span><span class="san"></span>';
      const spans = row.querySelectorAll('span');
      spans[0].textContent = `${i / 2 + 1}.`;
      for (const j of [0, 1]) {
        const m = hist[i + j];
        if (!m) continue;
        spans[1 + j].textContent = m.san;
        spans[1 + j].dataset.ply = String(i + j + 1);
        spans[1 + j].onclick = () => showPly(i + j + 1);
      }
      movesEl.appendChild(row);
    }
    movesEl.scrollTop = movesEl.scrollHeight;
    markMoves();
  }
  if (viewPly === null) renderCards();
}

// ------------------------------------------------------------ cartas ativas e fantasmas passo a passo

async function runAnalysis(): Promise<void> {
  const fen = game.fen();
  const seq = ++analysisSeq;
  analysis = null;
  renderCards();
  if (game.status().over || hintEl.value === 'off') return;
  const res = await engine.tactics(game.initialFen(), game.uciHistory());
  if (seq !== analysisSeq || game.fen() !== fen) return;
  analysis = res.result;
  analysisFen = fen;
  renderCards();
}

function lineSanParts(fen: string, line: string[]): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san); } catch { break; }
  }
  return out;
}

function flipTurn(fen: string): string {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

interface GhostState {
  cardId: TacticId;
  report: TacticReport;
  fens: string[];
  step: number;
  paused: boolean;
  timer: number;
}
let ghost: GhostState | null = null;

function stopGhost(): void {
  if (ghost) window.clearTimeout(ghost.timer);
  ghost = null;
  board.showGhost(null, game.fen());
  syncGhostUi();
}

function syncGhostUi(): void {
  for (const el of cardsEl.querySelectorAll<HTMLElement>('.card')) {
    const active = !!ghost && el.dataset.card === ghost.cardId;
    el.querySelectorAll<HTMLElement>('.lpill').forEach((p) => {
      p.classList.toggle('cur', active && Number(p.dataset.step) === ghost!.step);
    });
    const playBtn = el.querySelector<HTMLButtonElement>('[data-g="toggle"]');
    if (playBtn) playBtn.innerHTML = active && !ghost!.paused ? '&#10074;&#10074;' : '&#9654;';
    const hintSpan = el.querySelector<HTMLElement>('.ghint');
    if (hintSpan) hintSpan.textContent = el.classList.contains('sel') ? t('tapToHide') : t('tapToSee');
  }
}

function showGhostStep(idx: number): void {
  if (!ghost) return;
  ghost.step = Math.max(0, Math.min(idx, ghost.fens.length - 1));
  board.showGhost(ghost.fens[ghost.step], game.fen());
  syncGhostUi();
}

function scheduleGhostTick(): void {
  if (!ghost || ghost.paused) return;
  window.clearTimeout(ghost.timer);
  const more = ghost.step + 1 < ghost.fens.length;
  ghost.timer = window.setTimeout(() => {
    if (!ghost || ghost.paused) return;
    if (more) {
      showGhostStep(ghost.step + 1);
      scheduleGhostTick();
    } else {
      ghost.paused = true;
      syncGhostUi();
    }
  }, more ? 1050 : 1800);
}

function useCard(cardId: TacticId, r: TacticReport, explicit = true): void {
  if (hintEl.value !== 'beginner' || busy) return;
  window.clearTimeout(peekTimer);
  const fenNow = game.fen();
  if (explicit) peekedFen = fenNow;
  else peekTimer = window.setTimeout(() => { if (game.fen() === fenNow && ghost) peekedFen = fenNow; }, 1100);
  stopGhost();
  const base = r.side === 'attack' ? game.fen() : flipTurn(game.fen());
  const fens: string[] = [];
  const c = new Chess(base);
  for (const u of r.line) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); } catch { break; }
    fens.push(c.fen());
  }
  if (!fens.length) return;
  ghost = { cardId, report: r, fens, step: 0, paused: false, timer: 0 };
  showGhostStep(0);
  scheduleGhostTick();
}

const deck = new DeckCompendium($('deck'), $('deckDetail'), prog);

const ICON_VOL_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const ICON_VOL_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
const soundBtn = $('sound');
const paintSound = () => {
  soundBtn.innerHTML = deck.sound ? ICON_VOL_ON : ICON_VOL_OFF;
  soundBtn.classList.toggle('muted', !deck.sound);
  soundBtn.title = deck.sound ? t('soundOn') : t('soundOff');
  soundBtn.setAttribute('aria-label', soundBtn.title);
};
soundBtn.onclick = () => { deck.setSound(!deck.sound); paintSound(); if (deck.sound) playSound('cardSelect', true); };

const volRange = $<HTMLInputElement>('volRange');
const volVal = $('volVal');
volRange.value = String(Math.round(getVolume() * 100));
volVal.textContent = `${volRange.value}%`;
volRange.oninput = () => {
  const pct = Number(volRange.value);
  volVal.textContent = `${pct}%`;
  setVolume(pct / 100);
};
volRange.onchange = () => playSound('move', deck.sound);

const langEl = $<HTMLSelectElement>('lang');
langEl.value = getLang();
langEl.onchange = () => {
  setLang(langEl.value as Lang);
  applyUiLang();
  renderCards();
  paintPlayers();
  paintScoreHud(false);
  refreshStatus();
  if (deckModal.classList.contains('open')) deck.render();
};

function boardMap(fen: string): Map<string, string> {
  const m = new Map<string, string>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { m.set('abcdefgh'[f] + (8 - i), ch); f++; }
    }
  });
  return m;
}

let allFx: Effect[] = [];
let selId: string | null = null;
let selFen = '';

const lineKey = (sq: string) => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
function onLine(s: string, a: string, b: string): boolean {
  const [x, y] = lineKey(s), [x1, y1] = lineKey(a), [x2, y2] = lineKey(b);
  return (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1) === 0;
}

function escapeSquare(fen: string, sq: string, a: string, b: string, prefer: string[] = []): string | undefined {
  for (const u of prefer) if (u && u.slice(0, 2) === sq && !onLine(u.slice(2, 4), a, b)) return u.slice(2, 4);
  const bm = boardMap(fen);
  const p = bm.get(sq);
  if (!p) return undefined;
  const color = p === p.toUpperCase() ? 'w' : 'b';
  const parts = fen.split(' ');
  if (parts[1] !== color) { parts[1] = color; parts[3] = '-'; }
  let dests: string[] = [];
  try {
    dests = new Chess(parts.join(' ')).moves({ square: sq as Square, verbose: true }).map((m) => m.to);
  } catch { dests = []; }
  dests = dests.filter((d) => !onLine(d, a, b));
  if (!dests.length) return undefined;
  const [x0, y0] = lineKey(sq);
  const score = (d: string) => {
    const [x, y] = lineKey(d);
    return Math.max(Math.abs(x - x0), Math.abs(y - y0)) * 10 + Math.abs(x - 3.5) + Math.abs(y - 3.5);
  };
  return dests.sort((u, v) => score(u) - score(v))[0];
}

function effectOf(a: ActiveCard): Effect {
  const fx: Effect = { id: a.id, side: a.side, key: a.theme.key, targets: a.theme.targets, kind: a.kind };
  const line = a.report?.line ?? [];
  let fen = a.report && a.report.side !== 'attack' ? flipTurn(game.fen()) : game.fen();
  const [t0, t1] = fx.targets;
  if ((a.id === 'discoveredAttack' || a.id === 'discoveredCheck') && t0 && t1) {
    fx.dest = escapeSquare(fen, fx.key, t0, t1, line.slice(0, 1));
  } else if (a.id === 'skewer' && t0 && t1) {
    if (line[0] && line[0].slice(2, 4) === fx.key) {
      try {
        const c = new Chess(fen);
        c.move({ from: line[0].slice(0, 2), to: line[0].slice(2, 4), promotion: line[0][4] || undefined });
        fen = c.fen();
      } catch { /* mantém */ }
    }
    fx.dest = escapeSquare(fen, t0, fx.key, t1, line.slice(1, 2));
  }
  return fx;
}

function paintSelection(): void {
  const mode = hintEl.value;
  cardsEl.querySelectorAll<HTMLElement>('.card').forEach((el) => el.classList.toggle('sel', el.dataset.card === selId));
  board.setEffects(mode === 'beginner' && selId ? allFx.filter((f) => f.id === selId) : []);
  syncGhostUi();
}

let tacticStarts = new Map<string, ActiveCard>();

function revealTacticAt(sq: string): void {
  const c = tacticStarts.get(sq);
  if (!c || hintEl.value !== 'beginner') return;
  if (selId === c.id && selFen === game.fen()) return;
  pickCard(c, false);
}

function pickCard(c: ActiveCard, explicit = true): void {
  if (hintEl.value !== 'beginner') return;
  if (explicit) playSound('cardSelect', deck.sound);
  if (selId === c.id && selFen === game.fen()) {
    selId = null;
    stopGhost();
    paintSelection();
    return;
  }
  selId = c.id;
  selFen = game.fen();
  paintSelection();
  if (c.report) useCard(c.id, c.report, explicit);
  else stopGhost();
}

function openDeckCompendium(focusId?: TacticId): void {
  closeModals();
  deck.render(focusId);
  deckModal.classList.add('open');
}

function renderEmptyStage(title: string, sub: string, icon = '&#9816;'): void {
  const landedHtml = prog.match.landed.length
    ? `<div class="landed-wrap">
         <div class="landed-lbl">${t('matchLandedTitle')}</div>
         <div class="landed-chips">${prog.match.landed.map((id) => `<button type="button" class="lchip" data-open="${id}">&#9889; ${cardName(id)}</button>`).join('')}</div>
       </div>`
    : '';
  cardsEl.innerHTML = `
    <div class="stage-empty">
      <div class="slot-frame">
        <div class="slot-emblem">${icon}</div>
        <div class="slot-t"></div>
        <div class="slot-s"></div>
      </div>
      ${landedHtml}
      <button type="button" class="stage-cta" id="stageExploreBtn">${t('exploreDeckBtn')} (${prog.unlockedCount()}/14)</button>
    </div>`;
  (cardsEl.querySelector('.slot-t') as HTMLElement).textContent = title;
  (cardsEl.querySelector('.slot-s') as HTMLElement).textContent = sub;
  const explore = cardsEl.querySelector<HTMLButtonElement>('#stageExploreBtn');
  if (explore) explore.onclick = () => openDeckCompendium();
  cardsEl.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) => {
    b.onclick = () => openDeckCompendium(b.dataset.open as TacticId);
  });
}

function renderCards(): void {
  if (viewPly !== null) return;
  const mode = hintEl.value;
  cardsEl.innerHTML = '';
  allFx = [];
  board.setEffects([]);
  tacticStarts = new Map();
  activeAttackMoves = new Map();
  board.setTacticSquares([]);
  if (selFen !== game.fen()) selId = null;

  const bm = boardMap(game.fen());
  const viewer = viewerColor();
  const mineSq = (sq: string) => { const p = bm.get(sq); return !!p && (p === p.toUpperCase() ? 'w' : 'b') === viewer; };
  board.setHanging(mode === 'off' || game.status().over ? [] : hangingSquares(game.fen()).filter((sq) => defenseAllowed() || !mineSq(sq)));

  const setActiveCount = (n: number) => {
    activeCountEl.textContent = n > 0 ? `${n} ${n === 1 ? t('activeCount') : t('activeCountPl')}` : '0';
    activeCountEl.classList.toggle('lit', n > 0);
  };

  const off = () => { deck.update([]); setActiveCount(0); };
  if (game.status().over) { off(); renderEmptyStage(t('gameOver'), localizeGameText(game.status().text), '&#9813;'); return; }
  if (mode === 'off') { off(); renderEmptyStage(t('off'), '', '&#9675;'); return; }

  const fresh = analysis && analysisFen === game.fen() ? analysis : null;
  const me = viewerColor();
  const active: ActiveCard[] = [];
  const states = staticThemes(game.fen());
  const sideOf = (c: string) => (c === me ? 'attack' : 'defense');
  const NAMED: string[] = ['removeDefender', 'discoveredAttack', 'discoveredCheck', 'trappedPiece', 'skewer', 'fork', 'pin'];

  if (fresh) {
    for (const r of [fresh.attack, fresh.defense, ...(fresh.extra ?? [])]) {
      if (!r) continue;
      const side = sideOf(r.color);
      let added = false;
      for (const th of r.themes) {
        if (added) break;
        if (th.id === 'tactic' && r.line[0]) {
          const from = r.line[0].slice(0, 2), to = r.line[0].slice(2, 4);
          const h = states.find((x) => NAMED.includes(x.id) && x.color === r.color && (x.key === from || x.key === to));
          if (h) {
            if (!active.some((a) => a.id === h.id && a.side === side && a.kind === 'tactic')) active.push({ id: h.id, side, report: r, theme: { key: h.key, targets: h.targets }, kind: 'tactic' });
            added = true;
            continue;
          }
        }
        if (active.some((a) => a.id === th.id && a.side === side && a.kind === 'tactic')) continue;
        active.push({ id: th.id, side, report: r, theme: th, kind: 'tactic' });
        added = true;
      }
    }
  }
  for (const h of states) {
    const side = sideOf(h.color);
    if (active.some((a) => a.kind === 'tactic' && a.id === h.id && a.side === side)) continue;
    if (active.some((a) => a.kind === 'tactic' && a.side === side && a.theme.key === h.key)) continue;
    active.push({ id: h.id, side, theme: { key: h.key, targets: h.targets }, kind: 'state' });
  }
  if (!defenseAllowed()) for (let i = active.length - 1; i >= 0; i--) if (active[i].side === 'defense') active.splice(i, 1);

  deck.update(active);
  setActiveCount(active.length);

  tacticStarts = new Map();
  activeAttackMoves = new Map();
  for (const a of active) {
    const u = a.report?.line[0];
    if (a.kind === 'tactic' && a.side === 'attack' && a.report?.side === 'attack' && u) {
      if (!activeAttackMoves.has(u)) activeAttackMoves.set(u, { id: a.id, mateIn: a.report.mateIn });
      if (!activeAttackMoves.has(u.slice(0, 4))) activeAttackMoves.set(u.slice(0, 4), { id: a.id, mateIn: a.report.mateIn });
      if (mode === 'beginner' && !tacticStarts.has(u.slice(0, 2))) tacticStarts.set(u.slice(0, 2), a);
    }
  }
  board.setTacticSquares([...tacticStarts.keys()]);

  if (!active.length) {
    renderEmptyStage(fresh ? t('none') : t('analysing'), fresh ? t('noneSub') : '', fresh ? '&#9816;' : '&#8987;');
    return;
  }

  const singleHero = active.length === 1;
  const bmap = boardMap(game.fen());

  for (const a of active) {
    const r = a.report;
    const meta = TACTIC_META[a.id];
    const el = document.createElement('div');
    el.className = `card ${singleHero ? 'hero' : 'compact'} ${a.side}${a.kind === 'state' ? ' state' : ''}`;
    el.dataset.card = a.id;
    attachCardTilt(el, singleHero ? 10 : 7);

    const sub = r
      ? cardHint(a.id)
      : `${a.side === 'attack' ? t('yourChance') : t('watchOut')}: ${mode === 'beginner' ? describeState(a.id, a.theme.key, a.theme.targets, bmap) : cardHint(a.id)}`;

    if (mode === 'beginner') allFx.push(effectOf(a));

    const sanList = r && mode === 'beginner' ? lineSanParts(r.side === 'attack' ? game.fen() : flipTurn(game.fen()), r.line) : [];
    const pillsHtml = sanList.length
      ? `<div class="line-pills">${sanList.map((s, idx) => `<span class="lpill" data-step="${idx}">${s}</span>`).join('')}</div>`
      : '';
    const ctrlHtml = mode === 'beginner' && r
      ? `<div class="gctrl">
          <button type="button" data-g="prev" title="${t('ghostPrev')}">&#9664;</button>
          <button type="button" data-g="toggle" title="${t('ghostPlay')}">&#9654;</button>
          <button type="button" data-g="next" title="${t('ghostNext')}">&#9654;</button>
          <button type="button" data-g="replay" title="${t('ghostReplay')}">&#8635;</button>
          <span class="ghint">${t('tapToSee')}</span>
        </div>`
      : (mode === 'beginner' ? `<div class="gctrl"><span class="ghint">${t('tapToSee')}</span></div>` : '');

    const showPts = a.kind === 'tactic' && a.side === 'attack' && r?.side === 'attack';
    const ptsHtml = showPts ? `<span class="pts-chip">+${meta.points} pts</span>` : '';

    el.innerHTML =
      `<button type="button" class="info-btn" title="${t('deckTitle')}">i</button>` +
      `<div class="cimg">${cardFace(a.id, r?.mateIn)}</div>` +
      `<div class="txt">` +
        `<div class="tag-row"><span class="tag"></span>${ptsHtml}</div>` +
        `<div class="t"></div><div class="s"></div>${pillsHtml}${ctrlHtml}` +
      `</div>`;

    (el.querySelector('.tag') as HTMLElement).textContent = a.kind === 'state' ? t('onBoard')
      : a.side === 'defense' ? t('threat') : r?.side === 'attack' ? t('yourTactic') : t('yourChance');
    (el.querySelector('.t') as HTMLElement).textContent = cardName(a.id, r?.mateIn);
    (el.querySelector('.s') as HTMLElement).textContent = sub;

    const infoBtn = el.querySelector<HTMLButtonElement>('.info-btn');
    if (infoBtn) {
      infoBtn.onclick = (e) => {
        e.stopPropagation();
        openDeckCompendium(a.id);
      };
    }

    el.querySelectorAll<HTMLElement>('.lpill').forEach((p) => {
      p.onclick = (e) => {
        e.stopPropagation();
        if (!r || mode !== 'beginner') return;
        const step = Number(p.dataset.step);
        if (selId !== a.id || selFen !== game.fen() || !ghost || ghost.cardId !== a.id) {
          selId = a.id;
          selFen = game.fen();
          paintSelection();
          useCard(a.id, r);
        }
        if (ghost) {
          ghost.paused = true;
          window.clearTimeout(ghost.timer);
          showGhostStep(step);
        }
      };
    });

    el.querySelectorAll<HTMLButtonElement>('[data-g]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        if (!r || mode !== 'beginner') return;
        const act = btn.dataset.g;
        const ensureGhost = () => {
          if (selId !== a.id || selFen !== game.fen() || !ghost || ghost.cardId !== a.id) {
            selId = a.id;
            selFen = game.fen();
            paintSelection();
            useCard(a.id, r);
            return true;
          }
          return false;
        };
        if (act === 'replay') {
          selId = a.id;
          selFen = game.fen();
          paintSelection();
          useCard(a.id, r);
          return;
        }
        const justStarted = ensureGhost();
        if (!ghost) return;
        if (act === 'toggle') {
          if (justStarted) return;
          if (ghost.paused) {
            if (ghost.step >= ghost.fens.length - 1) showGhostStep(0);
            ghost.paused = false;
            scheduleGhostTick();
          } else {
            ghost.paused = true;
            window.clearTimeout(ghost.timer);
          }
          syncGhostUi();
        } else if (act === 'prev') {
          ghost.paused = true;
          window.clearTimeout(ghost.timer);
          showGhostStep(ghost.step - 1);
        } else if (act === 'next') {
          ghost.paused = true;
          window.clearTimeout(ghost.timer);
          showGhostStep(ghost.step + 1);
        }
      };
    });

    el.onclick = () => pickCard(a);
    cardsEl.appendChild(el);
  }

  if (!fresh) {
    const wait = document.createElement('div');
    wait.className = 'credit-note';
    wait.textContent = t('analysing');
    cardsEl.appendChild(wait);
  }
  allFx.sort((x, y) => (x.kind === 'tactic' ? 1 : 0) - (y.kind === 'tactic' ? 1 : 0));
  if (selId && !active.some((a) => a.id === selId)) selId = null;
  paintSelection();
}

// ------------------------------------------------------------ relógio

const tcEl = $<HTMLSelectElement>('tc');
{
  let group: HTMLOptGroupElement | null = null;
  for (const tc of TIME_CONTROLS) {
    const o = document.createElement('option');
    o.value = tc.id;
    o.textContent = tc.group ? `${tc.group} ${tc.label}` : tc.label;
    if (tc.group && group?.label !== tc.group) { group = document.createElement('optgroup'); group.label = tc.group; tcEl.appendChild(group); }
    (tc.group ? group! : tcEl).appendChild(o);
  }
  tcEl.value = localStorage.getItem('deckmate-tempo') ?? '10+0';
  if (!tcEl.value) tcEl.value = '10+0';
}

function paintClock(): void {
  paintPlayers(viewPly === null ? game.fen() : (viewPly === 0 ? game.initialFen() : game.history()[viewPly - 1].fenAfter));
}

function onFlag(side: 'w' | 'b'): void {
  if (game.status().over) return;
  game.end('timeout', side);
  if (online()) room?.send({ t: 'timeout', color: side });
  playSound('end', deck.sound);
  refresh();
}

const clock = new ChessClock(() => paintClock(), onFlag);

function resetClock(): void {
  clock.reset(tcById(tcEl.value));
  if (game.history().length && !game.status().over) clock.start(game.turn());
}

// ------------------------------------------------------------ cartas de defesa

const defEl = $<HTMLSelectElement>('defense');
defEl.value = localStorage.getItem('deckmate-defesa') === 'on' ? 'on' : 'off';
const defenseAllowed = () => defEl.value === 'on';
defEl.onchange = () => { localStorage.setItem('deckmate-defesa', defEl.value); refresh(); };

// ------------------------------------------------------------ controles e modais

function resetView(): void {
  if (premove) setPremove(null);
  viewPly = null;
  viewEl.style.display = 'none';
}

function newGame(): void {
  resetView();
  gameOverDismissed = false;
  gameOverEl.classList.remove('show');
  peekedFen = '';
  prog.resetMatch();
  paintScoreHud(false);
  game = new Game();
  analysis = null;
  resetClock();
  board.setFlipped(online() ? myColor === 'b' : cpuSide() === 'w');
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
  void maybeEngine();
}

const deckModal = $('deckModal');
const settingsModal = $('settingsModal');
const helpModal = $('helpModal');
const closeModals = () => {
  deckModal.classList.remove('open');
  settingsModal.classList.remove('open');
  helpModal.classList.remove('open');
};

$('openDeck').onclick = () => openDeckCompendium();
$('openDeckStage').onclick = () => openDeckCompendium();
$('openDeckStat').onclick = () => openDeckCompendium();
$('closeDeck').onclick = closeModals;
$('openSettings').onclick = () => { closeModals(); settingsModal.classList.add('open'); };
$('closeSettings').onclick = closeModals;
$('openHelp').onclick = () => { closeModals(); helpModal.classList.add('open'); };
$('closeHelp').onclick = closeModals;
deckModal.onclick = (e) => { if (e.target === deckModal) closeModals(); };
settingsModal.onclick = (e) => { if (e.target === settingsModal) closeModals(); };
helpModal.onclick = (e) => { if (e.target === helpModal) closeModals(); };

$('goRematch').onclick = () => $('new').click();
$('goReview').onclick = () => { gameOverDismissed = true; gameOverEl.classList.remove('show'); };

function applyUiLang(): void {
  const en = getLang() === 'en';
  document.documentElement.lang = en ? 'en' : 'pt-BR';
  $('stageTitle').textContent = t('activeStageTitle');
  $('openDeckLabel').textContent = en ? 'Deck' : 'Baralho';
  $('deckModalTitle').textContent = t('deckTitle');
  $('deckModalSub').textContent = t('deckSubtitle');
  $('lblMatchPts').textContent = en ? 'Match' : 'Partida';
  $('lblMatchCount').textContent = en ? 'Tactics' : 'Táticas';
  $('lblColl').textContent = t('collection');
  $('promoTitle').textContent = t('promoteTitle');
  $('new').textContent = t('newGame');
  $('undo').textContent = t('undo');
  $('flip').textContent = t('flip');
  $('resign').textContent = t('resign');
  $('goRematch').textContent = t('rematch');
  $('goReview').textContent = t('reviewBoard');
  $('lblLvl').textContent = t('level');
  $('lblHint').textContent = t('hints');
  $('lblOpp').textContent = t('opponent');
  $('lblTc').textContent = t('time');
  $('lblDefense').textContent = t('defense');
  $('lblFx').textContent = t('fxIntensity');
  $('lblVol').textContent = t('volume');
  $('lblLang').textContent = t('language');
  $('settingsTitle').textContent = t('settings');
  $('helpTitle').textContent = en ? 'How to play Deckmate' : 'Como jogar Deckmate';
  $('openDeck').title = t('deckTitle');
  $('openDeck').setAttribute('aria-label', t('deckTitle'));
  $('openSettings').title = t('settings');
  $('openSettings').setAttribute('aria-label', t('settings'));
  $('openHelp').title = t('help');
  $('openHelp').setAttribute('aria-label', t('help'));
  $('closeDeck').setAttribute('aria-label', t('close'));
  $('closeSettings').setAttribute('aria-label', t('close'));
  $('closeHelp').setAttribute('aria-label', t('close'));
  $('createRoom').textContent = t('createRoom');
  $('copyLink').textContent = t('copy');

  const setOpt = (sel: HTMLSelectElement, val: string, label: string) => {
    const o = sel.querySelector<HTMLOptionElement>(`option[value="${val}"]`);
    if (o) o.textContent = label;
  };
  setOpt(oppEl, 'cpu-b', t('oppCpuW'));
  setOpt(oppEl, 'cpu-w', t('oppCpuB'));
  setOpt(oppEl, 'human', t('oppHuman'));
  setOpt(oppEl, 'online', t('oppOnline'));
  setOpt(lvlEl, 'easy', t('lvlEasy'));
  setOpt(lvlEl, 'medium', t('lvlMedium'));
  setOpt(lvlEl, 'hard', t('lvlHard'));
  setOpt(hintEl, 'beginner', t('hintBeginner'));
  setOpt(hintEl, 'advanced', t('hintAdvanced'));
  setOpt(hintEl, 'off', t('hintOff'));
  setOpt(defEl, 'off', t('defOff'));
  setOpt(defEl, 'on', t('defOn'));
  setOpt(fxModeEl, 'full', t('fxFull'));
  setOpt(fxModeEl, 'subtle', t('fxSubtle'));

  $('helpBody').innerHTML = en
    ? `<div class="help-item"><strong>Active Cards Stage:</strong> only tactics available right now appear on the left. Open the <strong>Tactic Deck (14)</strong> anytime to explore every card, how to spot it, and your mastery progress.</div>
       <div class="help-item"><strong>Scoring &amp; Combos:</strong> earn XP for every tactic you execute! Get <strong>+25% Sharp Eye</strong> for executing without peeking at ghosts, <strong>×1.5</strong> in Advanced mode, <strong>+100</strong> on your first unlock of each card, and chain combos to climb ranks.</div>
       <div class="help-item"><strong>Beginner vs Advanced:</strong> Beginner lets you click the glowing piece or card to view animated board effects and step through ghost moves (&#9664; &#9654; &#8635;). Advanced lights up only the card so you find the move yourself.</div>
       <div class="help-item"><strong>Material &amp; Hanging Pieces:</strong> track captured pieces and material advantage (+N) above and below the board. Red squares highlight hanging pieces; right-click marks squares or draws arrows.</div>`
    : `<div class="help-item"><strong>Cartas Ativas:</strong> à esquerda aparecem apenas as táticas reais do momento. Abra o <strong>Baralho Tático (14)</strong> quando quiser para conhecer todas as cartas, dicas de como achá-las e sua coleção.</div>
       <div class="help-item"><strong>Pontos, Combos e Patentes:</strong> ganhe pontos ao executar táticas! Receba <strong>+25% Olho Clínico</strong> sem abrir os fantasmas, <strong>×1.5</strong> no modo Avançado, <strong>+100 pts</strong> ao desbloquear uma carta inédita e encadeie combos para subir de patente.</div>
       <div class="help-item"><strong>Iniciante vs Avançado:</strong> no Iniciante, toque na peça dourada ou na carta para ver o efeito no tabuleiro e controlar os fantasmas (&#9664; &#9654; &#8635;). No Avançado, só a carta acende para treinar seu olho tático.</div>
       <div class="help-item"><strong>Material e Peças Capturadas:</strong> acompanhe as peças comidas e a vantagem material (+N) nas barras do tabuleiro. Casa avermelhada indica peça pendurada; botão direito marca casas e desenha setas.</div>`;

  paintSound();
  paintScoreHud(false);
}

// ------------------------------------------------------------ sala online

const onlineBox = $('onlineBox');
const onlineStatusEl = $('onlineStatus');
const linkEl = $<HTMLInputElement>('roomLink');
const linkRow = $('linkRow');
let netStatus: NetStatus | null = null;
let netDetail = '';

const STATUS_TEXT: Record<NetStatus, string> = {
  abrindo: 'Abrindo a sala...',
  aguardando: 'Sala aberta. Mande o link para o seu amigo e espere ele entrar.',
  conectando: 'Conectando na sala...',
  conectado: 'Amigo conectado.',
  desconectado: 'Conexão perdida. Tentando de novo...',
  erro: 'Erro na conexão.',
};

function hostKey(code: string): string { return 'deckmate-sala-' + code; }

function saveHostGame(): void {
  if (!room || room.role !== 'host') return;
  try { localStorage.setItem(hostKey(room.code), JSON.stringify({ moves: game.uciHistory(), hostColor })); } catch { /* sem armazenamento */ }
}

function sendSync(): void {
  room?.send({ t: 'sync', moves: game.uciHistory(), hostColor, tc: tcEl.value });
}

function applyMoves(moves: string[]): void {
  resetView();
  gameOverDismissed = false;
  gameOverEl.classList.remove('show');
  prog.resetMatch();
  paintScoreHud(false);
  game = new Game();
  for (const u of moves) if (!game.moveUci(u)) break;
  stopGhost();
  analysis = null;
  resetClock();
  board.setFlipped(myColor === 'b');
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
}

let inbox: Promise<void> = Promise.resolve();
async function waitIdle(): Promise<void> {
  while (busy || board.isAnimating()) await new Promise((r) => setTimeout(r, 30));
}

async function onNet(m: NetMsg): Promise<void> {
  await waitIdle();
  if (!room) return;
  switch (m.t) {
    case 'sync':
      if (room.role !== 'guest') return;
      hostColor = m.hostColor;
      myColor = hostColor === 'w' ? 'b' : 'w';
      if (m.tc) tcEl.value = m.tc;
      applyMoves(m.moves);
      break;
    case 'syncReq':
      if (room.role === 'host') sendSync();
      break;
    case 'move': {
      const n = game.history().length;
      if (m.n < n && game.history()[m.n]?.uci === m.uci) return;
      const rec = m.n === n && game.turn() !== myColor ? game.moveUci(m.uci) : null;
      if (!rec) {
        if (room.role === 'host') sendSync(); else room.send({ t: 'syncReq' });
        return;
      }
      await playedMove(rec, true, true, m.ms);
      break;
    }
    case 'resign':
      if (!game.status().over) { game.end('resign', m.color); clock.stop(); refresh(); }
      break;
    case 'timeout':
      if (!game.status().over) { clock.set(m.color, 0); clock.stop(); game.end('timeout', m.color); playSound('end', deck.sound); refresh(); }
      break;
  }
}

function refreshOnline(): void {
  const on = online();
  onlineBox.style.display = on ? '' : 'none';
  $('undo').style.display = on ? 'none' : '';
  $('lvlLabel').style.display = oppEl.value.startsWith('cpu') ? '' : 'none';
  if (!on) return;
  const you = myColor === 'w' ? 'brancas' : 'pretas';
  let txt = room ? (netStatus ? STATUS_TEXT[netStatus] : '') : 'Crie uma sala e mande o link para um amigo.';
  if (netStatus === 'erro' && netDetail) txt = netDetail;
  if (room && netStatus === 'conectado') txt += ` Você joga de ${you}.`;
  onlineStatusEl.textContent = txt;
  linkRow.style.display = room && room.role === 'host' ? '' : 'none';
  if (room) linkEl.value = room.link();
  $('createRoom').style.display = room ? 'none' : '';
}

function openRoom(role: 'host' | 'guest', code: string): void {
  room?.close();
  netStatus = null;
  netDetail = '';
  const r = new OnlineRoom(role, code, {
    status(s, detail) {
      if (room !== r) return;
      netStatus = s;
      netDetail = detail ?? '';
      if (s === 'desconectado') setTimeout(() => { if (room === r && !r.connected) r.reconnect(); }, 2000);
      refreshOnline();
      refresh();
    },
    message(m) { inbox = inbox.then(() => onNet(m)); },
    joined() { sendSync(); },
  });
  room = r;
  if (role === 'host') {
    let saved: { moves: string[]; hostColor: Color } | null = null;
    try { saved = JSON.parse(localStorage.getItem(hostKey(code)) ?? 'null'); } catch { saved = null; }
    hostColor = saved?.hostColor ?? 'w';
    myColor = hostColor;
    applyMoves(saved?.moves ?? []);
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('sala', code);
    u.searchParams.set('anfitriao', '1');
    history.replaceState(null, '', u.toString());
  } else {
    myColor = 'b';
    applyMoves([]);
  }
  r.start();
  refreshOnline();
}

function leaveRoom(): void {
  room?.close();
  room = null;
  netStatus = null;
  const u = new URL(location.href);
  if (u.searchParams.has('sala')) { u.search = ''; history.replaceState(null, '', u.toString()); }
}

$('createRoom').onclick = () => openRoom('host', newRoomCode());
$('copyLink').onclick = async () => {
  try { await navigator.clipboard.writeText(linkEl.value); $('copyLink').textContent = t('copied'); }
  catch { linkEl.select(); }
  setTimeout(() => { $('copyLink').textContent = t('copy'); }, 1500);
};

$('resign').onclick = () => {
  if (busy || thinking || game.status().over) return;
  const loser: Color = online() ? myColor : cpuSide() ? (cpuSide() === 'w' ? 'b' : 'w') : game.turn();
  if (!confirm(t('confirmResign'))) return;
  game.end('resign', loser);
  clock.stop();
  if (online()) room?.send({ t: 'resign', color: loser });
  refresh();
};

$('new').onclick = () => {
  if (busy || thinking) return;
  if (online()) {
    if (!room) return;
    if (room.role !== 'host') { alert(t('hostOnlyNew')); return; }
    hostColor = hostColor === 'w' ? 'b' : 'w';
    myColor = hostColor;
    applyMoves([]);
    saveHostGame();
    sendSync();
    refreshOnline();
    return;
  }
  newGame();
};
$('undo').onclick = () => {
  if (busy || thinking || online()) return;
  resetView();
  gameOverDismissed = false;
  gameOverEl.classList.remove('show');
  game.undo();
  if (cpuSide() === game.turn()) game.undo();
  if (clock.enabled && game.history().length) clock.start(game.turn()); else if (clock.enabled) clock.stop();
  void board.setPosition(game.fen(), true);
  board.clearSelection();
  refresh();
  void runAnalysis();
};
$('flip').onclick = () => { board.setFlipped(!board.isFlipped()); paintClock(); };
tcEl.onchange = () => {
  localStorage.setItem('deckmate-tempo', tcEl.value);
  if (online()) {
    if (!room || room.role !== 'host') { alert(t('hostOnlyTime')); return; }
    applyMoves([]);
    saveHostGame();
    sendSync();
    return;
  }
  newGame();
};
oppEl.onchange = () => {
  if (!online()) { leaveRoom(); myColor = 'w'; }
  refreshOnline();
  newGame();
};
hintEl.onchange = () => { refresh(); void runAnalysis(); };

const curPly = () => viewPly ?? game.history().length;
$('navFirst').onclick = () => showPly(0);
$('navPrev').onclick = () => showPly(curPly() - 1);
$('navNext').onclick = () => showPly(curPly() + 1);
$('navLast').onclick = () => goLive();
viewEl.onclick = () => goLive();
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModals(); return; }
  if (deckModal.classList.contains('open')) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); deck.step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); deck.step(1); }
    return;
  }
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (settingsModal.classList.contains('open') || helpModal.classList.contains('open')) return;
  const go: Record<string, () => void> = {
    ArrowLeft: () => showPly(curPly() - 1),
    ArrowRight: () => showPly(curPly() + 1),
    ArrowUp: () => showPly(0),
    ArrowDown: () => goLive(),
  };
  const f = go[e.key];
  if (f) { e.preventDefault(); f(); }
});

// Acesso para testes automatizados
(window as unknown as Record<string, unknown>).__deckmate = {
  game: () => game,
  board,
  premove: () => premove,
  clock: () => clock,
  progression: prog,
  busy: () => busy || thinking || board.isAnimating(),
  online: () => ({ role: room?.role ?? null, code: room?.code ?? null, connected: !!room?.connected, myColor, status: netStatus }),
  analysis: () => (analysisFen === game.fen() ? analysis : null),
  engine,
  play: (uci: string) => userMove(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, false),
  loadFen: (fen: string) => {
    resetView();
    gameOverDismissed = false;
    gameOverEl.classList.remove('show');
    game = new Game(fen);
    board.setPosition(game.fen());
    board.clearSelection();
    refresh();
    void runAnalysis();
  },
};

applyUiLang();

{
  const q = new URLSearchParams(location.search);
  const code = q.get('sala');
  if (code && /^[a-z0-9]{4,12}$/.test(code)) {
    oppEl.value = 'online';
    openRoom(q.get('anfitriao') === '1' ? 'host' : 'guest', code);
  } else {
    refreshOnline();
    newGame();
  }
}
