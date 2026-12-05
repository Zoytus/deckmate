/** Catálogo de cartas. Cada carta é um padrão tático real do xadrez. */
export type TacticId =
  | 'mate'
  | 'backRankMate'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discoveredAttack'
  | 'discoveredCheck'
  | 'doubleCheck'
  | 'hangingPiece'
  | 'removeDefender'
  | 'deflection'
  | 'attraction'
  | 'promotion'
  | 'tactic';

export interface CardInfo {
  id: TacticId;
  name: string;
  en: string;
  hint: string;
}

/** Ordem = prioridade de exibição. */
export const CARDS: CardInfo[] = [
  { id: 'mate', name: 'Mate em N', en: 'Mate in N', hint: 'Existe uma sequência forçada que termina em xeque-mate.' },
  { id: 'backRankMate', name: 'Mate de corredor', en: 'Back Rank Mate', hint: 'O rei está preso na última fileira pelos próprios peões.' },
  { id: 'fork', name: 'Garfo', en: 'Fork', hint: 'Uma peça ataca duas peças valiosas ao mesmo tempo.' },
  { id: 'pin', name: 'Cravada', en: 'Pin', hint: 'Uma peça não pode sair da linha sem expor outra mais valiosa.' },
  { id: 'skewer', name: 'Espetada', en: 'Skewer', hint: 'Ataque a uma peça valiosa que, ao sair, entrega a peça de trás.' },
  { id: 'discoveredAttack', name: 'Ataque descoberto', en: 'Discovered Attack', hint: 'Uma peça sai da frente e revela o ataque de outra.' },
  { id: 'discoveredCheck', name: 'Xeque descoberto', en: 'Discovered Check', hint: 'Uma peça sai da frente e revela xeque.' },
  { id: 'doubleCheck', name: 'Xeque duplo', en: 'Double Check', hint: 'Duas peças dão xeque ao mesmo tempo: só o rei pode se mover.' },
  { id: 'hangingPiece', name: 'Peça pendurada', en: 'Hanging Piece', hint: 'Uma peça está sem defesa suficiente e pode ser capturada.' },
  { id: 'removeDefender', name: 'Remover o defensor', en: 'Remove the Defender', hint: 'Capture o defensor e a peça defendida cai.' },
  { id: 'deflection', name: 'Desvio', en: 'Deflection', hint: 'Force um defensor a sair do posto que protegia.' },
  { id: 'attraction', name: 'Atração', en: 'Decoy', hint: 'Atraia uma peça para uma casa onde ela vira alvo.' },
  { id: 'promotion', name: 'Promoção', en: 'Promotion', hint: 'Um peão chega à última fileira e vira peça.' },
  { id: 'tactic', name: 'Golpe tático', en: 'Tactic', hint: 'Existe uma sequência forçada que ganha material.' },
];

export const CARD_BY_ID: Record<TacticId, CardInfo> = Object.fromEntries(CARDS.map((c) => [c.id, c])) as Record<TacticId, CardInfo>;
