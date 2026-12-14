/** Idioma da interface, cartas, gamificação e enciclopédia: português ou inglês. */
import { CARD_BY_ID, type TacticId } from '../tactics/cards';

export type Lang = 'pt' | 'en';

let lang: Lang = localStorage.getItem('deckmate-idioma') === 'en' ? 'en' : 'pt';
export const getLang = (): Lang => lang;
export function setLang(l: Lang): void {
  lang = l;
  localStorage.setItem('deckmate-idioma', l);
}

const HINT_EN: Record<TacticId, string> = {
  mate: 'A forced sequence ends in checkmate.',
  backRankMate: 'The king is stuck on the back rank behind its own pawns.',
  fork: 'One piece attacks two valuable pieces at once.',
  pin: 'A piece cannot leave the line without exposing a more valuable one.',
  skewer: 'A valuable piece is attacked and, when it moves, the piece behind falls.',
  discoveredAttack: 'A piece moves out of the way and reveals an attack.',
  discoveredCheck: 'A piece moves out of the way and reveals check.',
  doubleCheck: 'Two pieces give check at once: only the king can move.',
  trappedPiece: 'Attack a piece that has nowhere to run.',
  removeDefender: 'Capture the defender and the defended piece falls.',
  deflection: 'Force a defender away from what it protects.',
  attraction: 'Lure a piece onto a square where it becomes a target.',
  promotion: 'A pawn reaches the last rank and becomes a piece.',
  tactic: 'A forced sequence wins material.',
};

export function cardName(id: TacticId, mateIn?: number | null): string {
  if (id === 'mate' && mateIn) return lang === 'en' ? `Mate in ${mateIn}` : `Mate em ${mateIn}`;
  return lang === 'en' ? CARD_BY_ID[id].en : CARD_BY_ID[id].name;
}

export function cardHint(id: TacticId): string {
  return lang === 'en' ? HINT_EN[id] : CARD_BY_ID[id].hint;
}

const STR = {
  yourTactic: ['Sua tática', 'Your tactic'],
  threat: ['Ameaça', 'Threat'],
  opponentThreat: ['Ameaça do adversário', 'Opponent threat'],
  both: ['Ataque e ameaça', 'Attack and threat'],
  onBoard: ['Na posição', 'On the board'],
  yourChance: ['Sua chance', 'Your chance'],
  watchOut: ['Cuidado', 'Watch out'],
  tapToSee: ['toque para ver', 'tap to preview'],
  tapToHide: ['toque para esconder', 'tap to hide'],
  none: ['Nenhuma carta ativa', 'No active card'],
  noneSub: ['Jogue normalmente — uma carta surge aqui só quando a tática for real.', 'Play naturally — a card appears here only when a tactic is real.'],
  analysing: ['Analisando a posição...', 'Analysing position...'],
  off: ['Dicas desligadas', 'Hints off'],
  activeStageTitle: ['Cartas Ativas', 'Active Cards'],
  deckTitle: ['Baralho Tático', 'Tactic Deck'],
  openDeckBtn: ['Ver baralho', 'View deck'],
  exploreDeckBtn: ['Explorar Baralho Tático', 'Explore Tactic Deck'],
  activeCount: ['ativa', 'active'],
  activeCountPl: ['ativas', 'active'],
  tacticExecuted: ['executado!', 'executed!'],
  tacticExecutedFem: ['executada!', 'executed!'],
  bonusAdvanced: ['Modo Avançado ×1.5', 'Advanced Mode ×1.5'],
  bonusSharpEye: ['Olho Clínico +25%', 'Sharp Eye +25%'],
  bonusFirst: ['Nova carta +100', 'New card +100'],
  bonusCombo: ['Combo', 'Combo'],
  rankUp: ['Nova patente', 'Rank up'],
  matchPoints: ['Pontos da partida', 'Match score'],
  streak: ['Combo', 'Streak'],
  collection: ['Coleção', 'Collection'],
  mastered: ['dominadas', 'mastered'],
  matchLandedTitle: ['Executadas nesta partida', 'Executed this match'],
  deckSubtitle: ['Clique em qualquer carta para aprender como reconhecer a tática e ver sua pontuação.', 'Click any card to learn how to spot the tactic and check its point reward.'],
  howToSpot: ['Como encontrar no tabuleiro', 'How to spot on the board'],
  example: ['Na prática', 'In practice'],
  reward: ['Recompensa base', 'Base reward'],
  yourStats: ['Seu histórico nesta carta', 'Your record on this card'],
  executedTimes: ['vezes executada', 'times executed'],
  executedOnce: ['1 vez executada', 'Executed 1 time'],
  notExecutedYet: ['Ainda não executada — encontre numa partida para +100 pts bônus!', 'Not executed yet — land it in a game for +100 bonus pts!'],
  prevCard: ['Anterior', 'Previous'],
  nextCard: ['Próxima', 'Next'],
  bonusTip: ['Dica: execute sem abrir os fantasmas (+25%) ou no modo Avançado (×1.5) e encadeie combos!', 'Tip: execute without peeking at ghosts (+25%) or in Advanced mode (×1.5), and chain combos!'],
  noCaptures: ['Sem capturas', 'No captures'],
  materialLabel: ['Material', 'Material'],
  advantageLabel: ['Vantagem', 'Advantage'],
  newGame: ['Novo jogo', 'New game'],
  undo: ['Desfazer', 'Undo'],
  flip: ['Girar', 'Flip'],
  resign: ['Desistir', 'Resign'],
  settings: ['Configurações', 'Settings'],
  help: ['Como jogar', 'How to play'],
  close: ['Fechar', 'Close'],
  soundOn: ['Som ligado', 'Sound on'],
  soundOff: ['Som desligado', 'Sound off'],
  opponent: ['Adversário', 'Opponent'],
  oppCpuW: ['Computador (você de brancas)', 'Computer (play as White)'],
  oppCpuB: ['Computador (você de pretas)', 'Computer (play as Black)'],
  oppHuman: ['Dois jogadores (local)', 'Two players (local)'],
  oppOnline: ['Online (amigo por link)', 'Online (friend via link)'],
  level: ['Nível', 'Level'],
  lvlEasy: ['Fácil', 'Easy'],
  lvlMedium: ['Médio', 'Medium'],
  lvlHard: ['Difícil', 'Hard'],
  hints: ['Dicas', 'Hints'],
  hintBeginner: ['Iniciante', 'Beginner'],
  hintAdvanced: ['Avançado', 'Advanced'],
  hintOff: ['Desligado', 'Off'],
  time: ['Tempo', 'Time'],
  defense: ['Cartas de defesa', 'Defense cards'],
  defOff: ['Proibidas (só seus ataques)', 'Disabled (attacks only)'],
  defOn: ['Permitidas (ver ameaças)', 'Enabled (show threats)'],
  language: ['Idioma', 'Language'],
  volume: ['Volume', 'Volume'],
  fxIntensity: ['Efeitos visuais', 'Visual effects'],
  fxFull: ['Completos', 'Full'],
  fxSubtle: ['Sutis (menos brilho)', 'Subtle (calmer)'],
  white: ['Brancas', 'White'],
  black: ['Pretas', 'Black'],
  you: ['Você', 'You'],
  computer: ['Computador', 'Computer'],
  friend: ['Amigo', 'Friend'],
  whiteTurn: ['Brancas jogam', 'White to move'],
  blackTurn: ['Pretas jogam', 'Black to move'],
  yourTurn: ['Sua vez', 'Your turn'],
  friendTurn: ['Vez do amigo', "Friend's turn"],
  waitingFriend: ['Aguardando amigo', 'Waiting for friend'],
  thinking: ['pensando...', 'thinking...'],
  gameOver: ['Fim de partida', 'Game over'],
  rematch: ['Nova partida', 'New game'],
  reviewBoard: ['Rever tabuleiro', 'Review board'],
  movesEmpty: ['Os lances da partida aparecerão aqui.', 'Game moves will appear here.'],
  promoteTitle: ['Escolha a peça de promoção', 'Choose promotion piece'],
  createRoom: ['Criar sala', 'Create room'],
  copy: ['Copiar', 'Copy'],
  copied: ['Copiado!', 'Copied!'],
  ghostPrev: ['Passo anterior', 'Previous step'],
  ghostPlay: ['Reproduzir / Pausar', 'Play / Pause'],
  ghostNext: ['Próximo passo', 'Next step'],
  ghostReplay: ['Repetir sequência', 'Replay sequence'],
  confirmResign: ['Desistir desta partida?', 'Resign this game?'],
  hostOnlyNew: ['Só quem criou a sala começa um jogo novo.', 'Only the room host can start a new game.'],
  hostOnlyTime: ['Só quem criou a sala escolhe o tempo.', 'Only the room host can change the clock.'],
} as const;

export function t(k: keyof typeof STR): string {
  return STR[k][lang === 'en' ? 1 : 0];
}

const FEM_TACTICS = new Set<TacticId>(['pin', 'skewer', 'trappedPiece', 'attraction', 'promotion']);
export function tacticExecutedLabel(id: TacticId, mateIn?: number | null): string {
  const name = cardName(id, mateIn);
  if (id === 'mate' || id === 'backRankMate') return `${name}!`;
  if (lang === 'en') return `${name} ${t('tacticExecuted')}`;
  return `${name} ${FEM_TACTICS.has(id) ? t('tacticExecutedFem') : t('tacticExecuted')}`;
}

// ---------------------------------------------------------------- descrição das situações

const PT_NAMES: Record<string, [string, boolean]> = { p: ['peão', false], n: ['cavalo', false], b: ['bispo', false], r: ['torre', true], q: ['dama', true], k: ['rei', false] };
const EN_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

function piece(board: Map<string, string>, sq: string, cap = false): string {
  const code = (board.get(sq) ?? 'p').toLowerCase();
  let s: string;
  if (lang === 'en') s = `the ${EN_NAMES[code]} on ${sq}`;
  else {
    const [n, fem] = PT_NAMES[code];
    s = `${fem ? 'a' : 'o'} ${n} de ${sq}`;
  }
  return cap ? s[0].toUpperCase() + s.slice(1) : s;
}

const fem = (board: Map<string, string>, sq: string) => PT_NAMES[(board.get(sq) ?? 'p').toLowerCase()][1];
const list = (xs: string[]) => {
  const and = lang === 'en' ? ' and ' : ' e ';
  return xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + and + xs[xs.length - 1];
};

function contract(s: string): string {
  return s
    .replace(/\bde o\b/g, 'do').replace(/\bde a\b/g, 'da')
    .replace(/\bpor o\b/g, 'pelo').replace(/\bpor a\b/g, 'pela');
}

export function describeState(id: TacticId, key: string, targets: string[], board: Map<string, string>): string {
  const s = rawState(id, key, targets, board);
  return lang === 'en' ? s : contract(s);
}

function rawState(id: TacticId, key: string, targets: string[], board: Map<string, string>): string {
  const P = (sq: string, cap = false) => piece(board, sq, cap);
  const en = lang === 'en';
  switch (id) {
    case 'pin': {
      const behindKing = (board.get(targets[1]) ?? '').toLowerCase() === 'k';
      if (en) return `${P(key, true)} is pinned to ${behindKing ? 'the king' : P(targets[1])} by ${P(targets[0])}.`;
      return `${P(key, true)} está ${fem(board, key) ? 'cravada' : 'cravado'} ${behindKing ? 'no rei' : (fem(board, targets[1]) ? 'na ' : 'no ') + P(targets[1]).slice(2)} por ${P(targets[0])}.`;
    }
    case 'skewer':
      return en ? `${P(key, true)} skewers ${P(targets[0])}; ${P(targets[1])} is behind.`
        : `${P(key, true)} espeta ${P(targets[0])}; atrás está ${P(targets[1])}.`;
    case 'fork':
      return en ? `${P(key, true)} attacks ${list(targets.map((s) => P(s)))} at once.`
        : `${P(key, true)} ataca ${list(targets.map((s) => P(s)))} ao mesmo tempo.`;
    case 'discoveredAttack':
      return en ? `If ${P(key)} moves, ${P(targets[0])} attacks ${P(targets[1])}.`
        : `Se ${P(key)} sair, ${P(targets[0])} ataca ${P(targets[1])}.`;
    case 'discoveredCheck':
      return en ? `If ${P(key)} moves, ${P(targets[0])} gives check.` : `Se ${P(key)} sair, ${P(targets[0])} dá xeque.`;
    case 'doubleCheck':
      return en ? 'Double check: only the king can move.' : 'Xeque duplo: só o rei pode se mover.';
    case 'trappedPiece':
      return en ? `${P(key, true)} is attacked and has no safe square.`
        : `${P(key, true)} está ${fem(board, key) ? 'atacada' : 'atacado'} e não tem casa segura.`;
    case 'removeDefender':
      return en ? `${P(key, true)} is the only defender of ${P(targets[0])}.`
        : `${P(key, true)} é o único defensor de ${P(targets[0])}.`;
    case 'deflection':
      return en ? `${P(key, true)} alone defends ${list(targets.map((s) => P(s)))}: it is overloaded.`
        : `${P(key, true)} defende ${fem(board, key) ? 'sozinha' : 'sozinho'} ${list(targets.map((s) => P(s)))}: está ${fem(board, key) ? 'sobrecarregada' : 'sobrecarregado'}.`;
    case 'promotion':
      return en ? `${P(key, true)} can promote on ${targets[0]}.` : `${P(key, true)} pode promover em ${targets[0]}.`;
    case 'backRankMate':
      return en ? `The king on ${key} is stuck on the back rank.` : `O rei de ${key} está preso na última fileira.`;
    default:
      return cardHint(id);
  }
}
