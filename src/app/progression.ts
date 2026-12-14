/**
 * Sistema de gamificação e coleção de táticas do Deckmate:
 * - Pontuação por carta executada, bônus de habilidade (Avançado, Olho Clínico sem espiar, Combo)
 * - Progresso persistente (XP total, patentes, cartas dominadas 0..14, contagem por carta)
 * - Enciclopédia/Guia detalhado de cada carta para o modal do Baralho Tático (PT/EN).
 */
import { CARDS, type TacticId } from '../tactics/cards';
import { getLang } from './i18n';

export type Rarity = 'classic' | 'rare' | 'epic' | 'legendary';

export interface TacticMeta {
  id: TacticId;
  points: number;
  rarity: Rarity;
  howToSpotPt: string;
  howToSpotEn: string;
  examplePt: string;
  exampleEn: string;
}

export const TACTIC_META: Record<TacticId, TacticMeta> = {
  mate: {
    id: 'mate', points: 400, rarity: 'legendary',
    howToSpotPt: 'Procure xeques forçados, casas de fuga bloqueadas do rei inimigo e sacrifícios que abrem colunas ou diagonais direto para o rei.',
    howToSpotEn: 'Look for forcing checks, blocked king escape squares, and sacrifices that open files or diagonals straight to the enemy king.',
    examplePt: 'Ex.: sacrifício de dama seguido de xeque-mate com torre ou cavalo.',
    exampleEn: 'E.g., a queen sacrifice followed by checkmate with a rook or knight.',
  },
  backRankMate: {
    id: 'backRankMate', points: 350, rarity: 'legendary',
    howToSpotPt: 'Observe se o rei adversário está preso atrás dos próprios peões na 1ª ou 8ª fileira sem nenhuma "janelinha" (casa de fuga).',
    howToSpotEn: 'Check whether the enemy king is trapped behind its own pawns on the 1st or 8th rank with no escape square ("luft").',
    examplePt: 'Ex.: torre ou dama invade a última fileira dando xeque-mate instantâneo.',
    exampleEn: 'E.g., a rook or queen invades the back rank for an instant checkmate.',
  },
  doubleCheck: {
    id: 'doubleCheck', points: 300, rarity: 'epic',
    howToSpotPt: 'Quando uma peça pode sair da linha de outra e, ao mesmo tempo, dar xeque também: o adversário é obrigado a mover o rei.',
    howToSpotEn: 'When a piece uncovers a sliding check while giving check itself: the opponent cannot block or capture both, only move the king.',
    examplePt: 'Ex.: cavalo salta dando xeque enquanto libera a torre ou bispo atrás dele.',
    exampleEn: 'E.g., a knight jumps to give check while unmasking a rook or bishop behind it.',
  },
  discoveredCheck: {
    id: 'discoveredCheck', points: 250, rarity: 'epic',
    howToSpotPt: 'Procure alinhamentos entre sua torre, bispo ou dama e o rei inimigo separados por apenas uma peça sua — ela ganha um lance "grátis".',
    howToSpotEn: 'Spot alignments between your rook, bishop, or queen and the enemy king separated by one of your pieces — it gains a "free" attacking move.',
    examplePt: 'Ex.: bispo sai capturando uma dama enquanto a torre atrás dá xeque no rei.',
    exampleEn: 'E.g., a bishop moves to win a queen while the rook behind delivers check.',
  },
  attraction: {
    id: 'attraction', points: 240, rarity: 'epic',
    howToSpotPt: 'Veja se sacrificar numa casa força o rei ou a dama adversária a pisar exatamente onde sofre um garfo, espetada ou mate.',
    howToSpotEn: 'Look for sacrifices that lure the enemy king or queen onto a square where they immediately walk into a fork, skewer, or mate.',
    examplePt: 'Ex.: sacrifício de torre forçando o rei a capturar e cair em um garfo de cavalo.',
    exampleEn: 'E.g., sacrificing a rook to pull the king into a knight fork.',
  },
  deflection: {
    id: 'deflection', points: 220, rarity: 'epic',
    howToSpotPt: 'Identifique uma peça inimiga sobrecarregada que protege duas coisas importantes ao mesmo tempo e force-a a abandonar um dos postos.',
    howToSpotEn: 'Find an overloaded defender guarding two critical squares or pieces at once, and force it away from one of its duties.',
    examplePt: 'Ex.: oferecer uma torre com xeque para desviar a dama que defendia o mate.',
    exampleEn: 'E.g., offering a rook with check to lure the queen away from defending mate.',
  },
  skewer: {
    id: 'skewer', points: 200, rarity: 'rare',
    howToSpotPt: 'Alinhe bispo, torre ou dama contra uma peça muito valiosa (rei ou dama) com outra peça desprotegida logo atrás na mesma linha.',
    howToSpotEn: 'Line up a bishop, rook, or queen against a high-value piece (king or queen) with another valuable piece right behind it.',
    examplePt: 'Ex.: torre dá xeque no rei e, quando ele sai da linha, captura a torre atrás.',
    exampleEn: 'E.g., a rook checks the king and captures the rook standing behind it.',
  },
  discoveredAttack: {
    id: 'discoveredAttack', points: 190, rarity: 'rare',
    howToSpotPt: 'Procure peças suas bloqueando sua própria torre, bispo ou dama apontados para um alvo adversário. Mover a peça da frente com ameaça cria ataque duplo.',
    howToSpotEn: 'Look for your own piece blocking your slider aimed at an enemy target. Moving the front piece with a threat creates two problems at once.',
    examplePt: 'Ex.: bispo sai ameaçando mate enquanto a torre atrás ataca a dama.',
    exampleEn: 'E.g., a bishop moves with a mate threat while the rook behind attacks the queen.',
  },
  trappedPiece: {
    id: 'trappedPiece', points: 180, rarity: 'rare',
    howToSpotPt: 'Peças inimigas avançadas demais (especialmente bispos na borda ou damas caçadoras de peões) muitas vezes ficam sem nenhuma casa segura.',
    howToSpotEn: 'Overextended enemy pieces (especially rim bishops or pawn-grabbing queens) often run out of safe retreat squares.',
    examplePt: 'Ex.: avançar peões fechando todas as diagonais de um bispo adversário.',
    exampleEn: 'E.g., pushing pawns to cut off every retreat square of an enemy bishop.',
  },
  removeDefender: {
    id: 'removeDefender', points: 180, rarity: 'rare',
    howToSpotPt: 'Quando uma peça adversária parece defendida, conte quantos defensores ela tem: se houver só um, capturar esse defensor deixa a peça solta.',
    howToSpotEn: 'When an enemy piece looks protected, count its defenders: if there is only one, capturing that defender wins the piece behind it.',
    examplePt: 'Ex.: capturar o cavalo que era o único defensor de um bispo no centro.',
    exampleEn: 'E.g., capturing the lone knight defending an enemy bishop in the center.',
  },
  promotion: {
    id: 'promotion', points: 160, rarity: 'rare',
    howToSpotPt: 'Peões passados na 6ª ou 7ª fileira valem ouro: procure avanços forçados ou sacrifícios que liberam a casa de coroação.',
    howToSpotEn: 'Passed pawns on the 6th or 7th rank are lethal: look for forcing pushes or clearances that guarantee queening.',
    examplePt: 'Ex.: avançar o peão até a última fileira promovendo a dama com vantagem decisiva.',
    exampleEn: 'E.g., pushing a passed pawn to the final rank to crown a new queen.',
  },
  fork: {
    id: 'fork', points: 150, rarity: 'rare',
    howToSpotPt: 'Cavalos adoram peças inimigas na mesma cor de casa! Peões, damas e reis também criam garfos letais quando dois alvos ficam expostos.',
    howToSpotEn: 'Knights love enemy pieces sitting on the same square color! Pawns and queens also create lethal forks whenever two targets are loose.',
    examplePt: 'Ex.: cavalo salta para c7 atacando rei e torre ao mesmo tempo.',
    exampleEn: 'E.g., a knight jumps to c7 attacking the king and rook simultaneously.',
  },
  pin: {
    id: 'pin', points: 150, rarity: 'rare',
    howToSpotPt: 'Sempre que uma peça inimiga estiver na frente do rei ou da dama, ataque a peça cravada com peões ou peças menores — ela não pode fugir!',
    howToSpotEn: 'Whenever an enemy piece shields their king or queen, pile up on the pinned piece with pawns or minor pieces — it cannot move away!',
    examplePt: 'Ex.: bispo crava o cavalo no rei e um peão avança para ganhá-lo.',
    exampleEn: 'E.g., a bishop pins a knight to the king and a pawn advances to win it.',
  },
  tactic: {
    id: 'tactic', points: 120, rarity: 'classic',
    howToSpotPt: 'Calcule sempre na ordem: xeques, capturas e ameaças diretas. Sequências forçadas costumam vencer material limpo.',
    howToSpotEn: 'Always calculate in order: checks, captures, and direct threats. Forcing sequences often win clean material.',
    examplePt: 'Ex.: combinação forçada de lances que termina com ganho líquido de peça.',
    exampleEn: 'E.g., a forcing tactical combination ending in clean material gain.',
  },
};

export interface RankInfo {
  minXp: number;
  pt: string;
  en: string;
  icon: string;
}

export const RANKS: RankInfo[] = [
  { minXp: 0, pt: 'Aprendiz', en: 'Apprentice', icon: '♟' },
  { minXp: 500, pt: 'Tático', en: 'Tactician', icon: '♞' },
  { minXp: 1500, pt: 'Estrategista', en: 'Strategist', icon: '♝' },
  { minXp: 3500, pt: 'Mestre das Cartas', en: 'Card Master', icon: '♜' },
  { minXp: 7000, pt: 'Grão-Mestre Tático', en: 'Tactical GM', icon: '♛' },
  { minXp: 12000, pt: 'Lenda do Deckmate', en: 'Deckmate Legend', icon: '♚' },
];

export interface ProfileState {
  xp: number;
  totalExecuted: number;
  bestStreak: number;
  counts: Partial<Record<TacticId, number>>;
}

export interface MatchStats {
  points: number;
  executed: number;
  streak: number;
  bestStreak: number;
  landed: TacticId[];
}

export interface RewardBreakdown {
  id: TacticId;
  base: number;
  total: number;
  streak: number;
  comboMult: number;
  advancedBonus: boolean;
  sharpEyeBonus: boolean;
  firstDiscovery: boolean;
  leveledUp: boolean;
  newRank: RankInfo;
}

const STORAGE_KEY = 'deckmate-perfil-v1';

function loadProfile(): ProfileState {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      return {
        xp: Number(raw.xp) || 0,
        totalExecuted: Number(raw.totalExecuted) || 0,
        bestStreak: Number(raw.bestStreak) || 0,
        counts: raw.counts && typeof raw.counts === 'object' ? raw.counts : {},
      };
    }
  } catch { /* fallback */ }
  return { xp: 0, totalExecuted: 0, bestStreak: 0, counts: {} };
}

function saveProfile(p: ProfileState): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* sem armazenamento */ }
}

export function rankFor(xp: number): { current: RankInfo; next: RankInfo | null; progress: number } {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].minXp) idx = i;
  const current = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  const progress = next ? Math.min(1, Math.max(0, (xp - current.minXp) / (next.minXp - current.minXp))) : 1;
  return { current, next, progress };
}

export function rarityLabel(r: Rarity): string {
  const en = getLang() === 'en';
  switch (r) {
    case 'legendary': return en ? 'Legendary' : 'Lendária';
    case 'epic': return en ? 'Epic' : 'Épica';
    case 'rare': return en ? 'Rare' : 'Rara';
    default: return en ? 'Classic' : 'Clássica';
  }
}

export class Progression {
  profile: ProfileState = loadProfile();
  match: MatchStats = { points: 0, executed: 0, streak: 0, bestStreak: 0, landed: [] };

  resetMatch(): void {
    this.match = { points: 0, executed: 0, streak: 0, bestStreak: 0, landed: [] };
  }

  /** Jogador deixou passar uma oportunidade tática acesa: quebra o combo atual. */
  missedOpportunity(): void {
    this.match.streak = 0;
  }

  /** Registra uma tática executada e calcula pontos + bônus + descoberta inédita. */
  recordTactic(id: TacticId, opts: { advancedMode: boolean; peekedGhosts: boolean }): RewardBreakdown {
    const prevRank = rankFor(this.profile.xp).current;
    const meta = TACTIC_META[id];
    const base = meta.points;

    this.match.streak += 1;
    if (this.match.streak > this.match.bestStreak) this.match.bestStreak = this.match.streak;
    if (this.match.streak > this.profile.bestStreak) this.profile.bestStreak = this.match.streak;

    const comboMult = this.match.streak >= 4 ? 2.0 : this.match.streak === 3 ? 1.5 : this.match.streak === 2 ? 1.25 : 1.0;
    const advancedBonus = opts.advancedMode;
    const sharpEyeBonus = !opts.advancedMode && !opts.peekedGhosts;

    let mult = comboMult;
    if (advancedBonus) mult *= 1.5;
    else if (sharpEyeBonus) mult *= 1.25;

    const firstDiscovery = !(this.profile.counts[id] && this.profile.counts[id]! > 0);
    const total = Math.round((base * mult) / 5) * 5 + (firstDiscovery ? 100 : 0);

    this.match.points += total;
    this.match.executed += 1;
    this.match.landed.push(id);

    this.profile.xp += total;
    this.profile.totalExecuted += 1;
    this.profile.counts[id] = (this.profile.counts[id] ?? 0) + 1;
    saveProfile(this.profile);

    const newRank = rankFor(this.profile.xp).current;
    return {
      id,
      base,
      total,
      streak: this.match.streak,
      comboMult,
      advancedBonus,
      sharpEyeBonus,
      firstDiscovery,
      leveledUp: newRank.minXp > prevRank.minXp,
      newRank,
    };
  }

  unlockedCount(): number {
    return CARDS.filter((c) => (this.profile.counts[c.id] ?? 0) > 0).length;
  }

  countOf(id: TacticId): number {
    return this.profile.counts[id] ?? 0;
  }
}
