/** Idioma das cartas: português ou inglês. */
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
  tapToSee: ['toque para ver', 'tap to see'],
  none: ['Nenhuma tática agora', 'No tactic right now'],
  analysing: ['Analisando a posição...', 'Analysing the position...'],
  off: ['Dicas desligadas', 'Hints off'],
} as const;

export function t(k: keyof typeof STR): string {
  return STR[k][lang === 'en' ? 1 : 0];
}

// ---------------------------------------------------------------- descrição das situações

const PT_NAMES: Record<string, [string, boolean]> = { p: ['peão', false], n: ['cavalo', false], b: ['bispo', false], r: ['torre', true], q: ['dama', true], k: ['rei', false] };
const EN_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** "o cavalo de f6" / "the knight on f6". */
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

/** Contrações do português: "de o" vira "do", "por a" vira "pela". */
function contract(s: string): string {
  return s
    .replace(/\bde o\b/g, 'do').replace(/\bde a\b/g, 'da')
    .replace(/\bpor o\b/g, 'pelo').replace(/\bpor a\b/g, 'pela');
}

/** Frase curta explicando a situação no tabuleiro. */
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
