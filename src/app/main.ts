import type { Square } from 'chess.js';
import { Chess } from 'chess.js';
import { Game, type PromotionPiece, type MoveRecord } from '../game/game';
import { EngineClient } from '../engine/client';
import { Board2D, type Target, type Effect } from '../board2d/Board2D';
import type { AnalysisResult, TacticReport } from '../tactics/analyze';
import { CARD_BY_ID } from '../tactics/cards';
import { hangingSquares } from '../tactics/see';
import { Deck, type ActiveCard } from './deck';
import { OnlineRoom, newRoomCode, type Color, type NetMsg, type NetStatus } from '../net/online';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $('status');
const movesEl = $('moves');
const cardsEl = $('cards');
const oppEl = $<HTMLSelectElement>('opp');
const hintEl = $<HTMLSelectElement>('hint');
const promoEl = $('promo');

const ENGINE_DEPTH = 4;

let game = new Game();
const engine = new EngineClient();
let busy = false; // animando ou motor pensando
let thinking = false;
let analysis: AnalysisResult | null = null;
let analysisFen = '';
let analysisSeq = 0;

// ------------------------------------------------------------ online
let room: OnlineRoom | null = null;
let myColor: Color = 'w';
let hostColor: Color = 'w';
const online = () => oppEl.value === 'online';

const cpuSide = (): 'w' | 'b' | null => (oppEl.value === 'cpu-b' ? 'b' : oppEl.value === 'cpu-w' ? 'w' : null);
const humanTurn = () => {
  if (game.status().over) return false;
  if (online()) return !!room?.connected && game.turn() === myColor;
  return game.turn() !== cpuSide();
};

const board = new Board2D($('board'), {
  canSelect(sq) {
    if (busy || !humanTurn()) return false;
    return game.legalMoves(sq as Square).length > 0;
  },
  targets(from): Target[] {
    const seen = new Map<string, boolean>();
    for (const m of game.legalMoves(from as Square)) seen.set(m.to, !!m.captured);
    return [...seen].map(([to, capture]) => ({ to, capture }));
  },
  onUserMove(from, to, dropped) {
    void userMove(from as Square, to as Square, dropped);
  },
});

function choosePromotion(): Promise<PromotionPiece> {
  promoEl.classList.add('show');
  return new Promise((resolve) => {
    for (const b of promoEl.querySelectorAll('button')) {
      (b as HTMLButtonElement).onclick = () => {
        promoEl.classList.remove('show');
        resolve((b as HTMLButtonElement).dataset.p as PromotionPiece);
      };
    }
  });
}

async function userMove(from: Square, to: Square, dropped: boolean): Promise<void> {
  if (busy) return;
  let promo: PromotionPiece = 'q';
  if (game.isPromotion(from, to)) {
    busy = true;
    promo = await choosePromotion();
    busy = false;
  }
  const rec = game.move(from, to, promo);
  if (!rec) { board.setPosition(game.fen()); return; }
  await playedMove(rec, !dropped);
}

async function playedMove(rec: MoveRecord, animate: boolean, remote = false): Promise<void> {
  if (online() && room) {
    if (!remote) room.send({ t: 'move', uci: rec.uci, n: game.history().length - 1 });
    if (room.role === 'host') saveHostGame();
  }
  busy = true;
  stopGhost();
  cardsEl.textContent = '';
  board.setEffects([]);
  await board.animateMove({ from: rec.from, to: rec.to, castle: rec.castle, enPassant: rec.enPassant }, rec.fenAfter, animate);
  busy = false;
  refresh();
  void runAnalysis();
  void maybeEngine();
}

async function maybeEngine(): Promise<void> {
  const side = cpuSide();
  if (!side || game.turn() !== side || game.status().over || thinking) return;
  thinking = true;
  refreshStatus();
  const fen = game.fen();
  const t0 = performance.now();
  const res = await engine.analyse(game.initialFen(), game.uciHistory(), ENGINE_DEPTH, 3000);
  // Pausa mínima para o lance do computador não parecer instantâneo
  const wait = 350 - (performance.now() - t0);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  thinking = false;
  if (game.fen() !== fen || !res.bestUci) { refresh(); return; }
  const rec = game.moveUci(res.bestUci);
  if (rec) await playedMove(rec, true);
}

function kingSquareInCheck(): string | null {
  if (!game.inCheck()) return null;
  const c = new Chess(game.fen());
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === game.turn()) return p.square;
  return null;
}

function refreshStatus(): void {
  const st = game.status();
  let who = game.turn() === 'w' ? 'Brancas' : 'Pretas';
  if (online() && room?.connected) who = game.turn() === myColor ? 'Sua vez' : 'Vez do amigo';
  else if (online()) who = 'Aguardando o amigo';
  statusEl.textContent = st.over
    ? `Fim: ${st.text} (${st.result})`
    : `${who}${online() ? '' : ' jogam'}${st.text ? ' · ' + st.text : ''}${thinking ? ' · computador pensando...' : ''}`;
}

function refresh(): void {
  const hist = game.history();
  const last = hist[hist.length - 1];
  board.setLastMove(last?.from ?? null, last?.to ?? null);
  board.setCheck(kingSquareInCheck());
  refreshStatus();
  movesEl.innerHTML = '';
  for (let i = 0; i < hist.length; i += 2) {
    const row = document.createElement('div');
    row.className = 'mv';
    row.innerHTML = '<span class="n"></span><span></span><span></span>';
    const spans = row.querySelectorAll('span');
    spans[0].textContent = `${i / 2 + 1}.`;
    spans[1].textContent = hist[i].san;
    spans[2].textContent = hist[i + 1]?.san ?? '';
    movesEl.appendChild(row);
  }
  movesEl.scrollTop = movesEl.scrollHeight;
  renderCards();
}

// ------------------------------------------------------------ cartas (versão simples; visual final na etapa 4)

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

function lineSan(fen: string, line: string[]): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san); } catch { break; }
  }
  return out.join(' ');
}

function flipTurn(fen: string): string {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

// Fantasmas: usar uma carta (modo iniciante) mostra a linha lance a lance com peças translúcidas
let ghost: { report: TacticReport; step: number; timer: number } | null = null;

function stopGhost(): void {
  if (ghost) window.clearTimeout(ghost.timer);
  ghost = null;
  board.showGhost(null, game.fen());
}

function useCard(r: TacticReport): void {
  if (hintEl.value !== 'beginner' || busy) return;
  stopGhost();
  const base = r.side === 'attack' ? game.fen() : flipTurn(game.fen());
  const fens: string[] = [];
  const c = new Chess(base);
  for (const u of r.line) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }); } catch { break; }
    fens.push(c.fen());
  }
  if (!fens.length) return;
  ghost = { report: r, step: 0, timer: 0 };
  const tick = () => {
    if (!ghost) return;
    board.showGhost(fens[ghost.step], game.fen());
    ghost.step++;
    ghost.timer = window.setTimeout(ghost.step < fens.length ? tick : () => stopGhost(), ghost.step < fens.length ? 900 : 1800);
  };
  tick();
}

const deck = new Deck($('deck'), (c) => { deck.select(c.id); useCard(c.report); });
const soundBtn = $('sound');
const paintSound = () => { soundBtn.textContent = deck.sound ? 'Som: ligado' : 'Som: desligado'; };
soundBtn.onclick = () => { deck.setSound(!deck.sound); paintSound(); };
paintSound();

function renderCards(): void {
  const mode = hintEl.value;
  cardsEl.innerHTML = '';
  board.setEffects([]);
  deck.select(null);
  // Peça pendurada não é carta: a casa fica avermelhada (some com as dicas desligadas)
  board.setHanging(mode === 'off' || game.status().over ? [] : hangingSquares(game.fen()));
  const off = () => deck.update([]);
  if (game.status().over) { off(); return; }
  if (mode === 'off') { off(); cardsEl.textContent = 'Dicas desligadas'; return; }
  const fresh = analysis && analysisFen === game.fen() ? analysis : null;
  if (!fresh) { off(); cardsEl.textContent = 'Analisando a posição...'; return; }
  // Só mostra as cartas a quem está jogando (no modo contra o computador, na vez do humano)
  if (!humanTurn()) { off(); cardsEl.textContent = online() ? 'Vez do amigo' : ''; return; }
  const reports = [fresh.attack, fresh.defense].filter((r): r is TacticReport => !!r);
  const active: ActiveCard[] = [];
  for (const r of reports) for (const t of r.themes) active.push({ id: t.id, side: r.side, report: r, theme: t });
  deck.update(active);
  if (!active.length) { cardsEl.textContent = 'Nenhuma tática agora'; return; }
  const fx: Effect[] = [];
  for (const a of active) {
    const r = a.report;
    const info = CARD_BY_ID[a.id];
    const el = document.createElement('div');
    el.className = 'card ' + r.side;
    el.dataset.card = a.id;
    const title = a.id === 'mate' && r.mateIn ? `Mate em ${r.mateIn}` : info.name;
    let sub = r.side === 'attack' ? 'Sua tática' : 'Ameaça do adversário';
    if (mode === 'beginner') {
      sub += ` · ${lineSan(r.side === 'attack' ? game.fen() : flipTurn(game.fen()), r.line)} · toque para ver`;
      fx.push({ id: a.id, side: r.side, key: a.theme.key, targets: a.theme.targets });
    } else {
      sub += ` · ${info.hint}`;
    }
    el.innerHTML = '<div class="t"></div><div class="s"></div>';
    (el.querySelector('.t') as HTMLElement).textContent = title;
    (el.querySelector('.s') as HTMLElement).textContent = sub;
    el.onclick = () => { deck.select(a.id); useCard(r); };
    cardsEl.appendChild(el);
  }
  if (mode === 'beginner') board.setEffects(fx);
}

// ------------------------------------------------------------ controles

function newGame(): void {
  game = new Game();
  analysis = null;
  board.setFlipped(online() ? myColor === 'b' : cpuSide() === 'w');
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
  void maybeEngine();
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
  room?.send({ t: 'sync', moves: game.uciHistory(), hostColor });
}

function applyMoves(moves: string[]): void {
  game = new Game();
  for (const u of moves) if (!game.moveUci(u)) break;
  stopGhost();
  analysis = null;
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
      applyMoves(m.moves);
      break;
    case 'syncReq':
      if (room.role === 'host') sendSync();
      break;
    case 'move': {
      const n = game.history().length;
      if (m.n < n && game.history()[m.n]?.uci === m.uci) return; // repetido
      const rec = m.n === n && game.turn() !== myColor ? game.moveUci(m.uci) : null;
      if (!rec) {
        // Divergiu: o anfitrião manda o estado dele
        if (room.role === 'host') sendSync(); else room.send({ t: 'syncReq' });
        return;
      }
      await playedMove(rec, true, true);
      break;
    }
    case 'resign':
      if (!game.status().over) { game.end('resign', m.color); refresh(); }
      break;
  }
}

function refreshOnline(): void {
  const on = online();
  onlineBox.style.display = on ? '' : 'none';
  $('undo').style.display = on ? 'none' : '';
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
    // Anfitrião volta à partida da mesma sala depois de recarregar a página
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
  try { await navigator.clipboard.writeText(linkEl.value); $('copyLink').textContent = 'Copiado'; }
  catch { linkEl.select(); }
  setTimeout(() => { $('copyLink').textContent = 'Copiar'; }, 1500);
};

$('resign').onclick = () => {
  if (busy || thinking || game.status().over) return;
  const loser: Color = online() ? myColor : cpuSide() ? (cpuSide() === 'w' ? 'b' : 'w') : game.turn();
  if (!confirm('Desistir desta partida?')) return;
  game.end('resign', loser);
  if (online()) room?.send({ t: 'resign', color: loser });
  refresh();
};

$('new').onclick = () => {
  if (busy || thinking) return;
  if (online()) {
    if (!room) return;
    if (room.role !== 'host') { alert('Só quem criou a sala começa um jogo novo.'); return; }
    // Troca as cores a cada jogo novo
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
  game.undo();
  if (cpuSide() === game.turn()) game.undo();
  board.setPosition(game.fen());
  board.clearSelection();
  refresh();
  void runAnalysis();
};
$('flip').onclick = () => { board.setFlipped(!board.isFlipped()); };
oppEl.onchange = () => {
  if (!online()) { leaveRoom(); myColor = 'w'; }
  refreshOnline();
  newGame();
};
hintEl.onchange = () => { refresh(); void runAnalysis(); };

// Acesso para testes automatizados
(window as unknown as Record<string, unknown>).__deckmate = {
  game: () => game,
  board,
  busy: () => busy || thinking || board.isAnimating(),
  online: () => ({ role: room?.role ?? null, code: room?.code ?? null, connected: !!room?.connected, myColor, status: netStatus }),
  analysis: () => (analysisFen === game.fen() ? analysis : null),
  loadFen: (fen: string) => {
    game = new Game(fen);
    board.setPosition(game.fen());
    board.clearSelection();
    refresh();
    void runAnalysis();
  },
};

// Link de convite (?sala=código) entra direto na sala; ?anfitriao=1 é o próprio criador voltando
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
