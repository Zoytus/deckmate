import { analyze, GAIN_THRESHOLD } from '../src/tactics/analyze';
import type { TacticId } from '../src/tactics/cards';
import { START_FEN } from '../src/core/board';

const ids = (r: { themes: { id: TacticId }[] } | null) => (r ? r.themes.map((t) => t.id) : []);

interface Positive {
  name: string;
  fen: string;
  expect: TacticId[];
  firstMove?: string;
  line?: string[];
}

// Posições construídas para cada padrão. Lado a jogar sempre tem a tática.
const POSITIVES: Positive[] = [
  { name: 'garfo de cavalo no rei e na torre', fen: 'r3k3/8/8/1N6/8/8/4P3/4K3 w - - 0 1', expect: ['fork'], firstMove: 'b5c7' },
  { name: 'cravada absoluta explorada por peão', fen: '4k3/1p3ppp/2n5/1B6/3P4/8/PP3PPP/6K1 w - - 0 1', expect: ['pin'], firstMove: 'd4d5' },
  { name: 'cravada relativa (cavalo cravado na dama)', fen: '4q1k1/5ppp/8/4n3/8/8/5PPP/4R2K w - - 0 1', expect: ['pin'], firstMove: 'f2f4' },
  { name: 'espetada de torre', fen: '8/2k4r/8/8/8/8/6PP/R5K1 w - - 0 1', expect: ['skewer'], firstMove: 'a1a7' },
  { name: 'ataque descoberto', fen: '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', expect: ['discoveredAttack'], firstMove: 'd3h7' },
  { name: 'xeque descoberto e duplo com garfo', fen: '4k3/5q2/8/8/4N3/8/5PPP/4R1K1 w - - 0 1', expect: ['discoveredCheck', 'doubleCheck'], firstMove: 'e4d6' },
  { name: 'peça presa (bispo sem fuga)', fen: '6k1/5ppp/1p6/b7/8/2P5/1P3PPP/6K1 w - - 0 1', expect: ['trappedPiece'], firstMove: 'b2b4' },
  // h3 em vez de h2: sem isso o bispo de e5 escapa com Bxh2+ (desesperado) e o tema deixa de ser remover o defensor
  { name: 'remover o defensor', fen: '6k1/5pp1/6np/4b3/8/3B3P/5PP1/4R1K1 w - - 0 1', expect: ['removeDefender'], firstMove: 'd3g6' },
  { name: 'desvio da dama com xeque', fen: '3r2k1/4qppp/8/2n5/1Q6/7P/5PP1/3R2K1 w - - 0 1', expect: ['deflection'], firstMove: 'd1d8' },
  { name: 'atração do rei para garfo', fen: '6k1/6pp/1q6/4N3/8/7P/6P1/5R1K w - - 0 1', expect: ['attraction', 'fork'], firstMove: 'f1f8' },
  { name: 'mate de corredor', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', expect: ['mate', 'backRankMate'], line: ['d1d8'] },
  { name: 'mate em 2', fen: 'k7/8/2K5/8/8/8/8/7R w - - 0 1', expect: ['mate'] },
  { name: 'garfo com as pretas', fen: '4k3/4p3/8/8/1n6/8/8/R3K3 b - - 0 1', expect: ['fork'], firstMove: 'b4c2' },
];

// Posições que parecem ter tática mas não têm. Nenhuma carta de ataque pode acender.
const NEGATIVES: Array<{ name: string; fen: string; moves?: string[]; attackOnly?: boolean }> = [
  { name: 'posição inicial', fen: START_FEN },
  { name: 'peão cravado na frente do rei (Bb5, d7 cravado) com as pretas', fen: START_FEN, moves: ['e2e4', 'e7e5', 'f1b5'] },
  { name: 'peão cravado na frente do rei, brancas a jogar', fen: 'rnbqkbnr/pppp1ppp/8/1B2p3/4P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 1' },
  { name: 'cravada sem ganho: cavalo cravado mas bem defendido', fen: 'r1bqk2r/pppp1ppp/2n2n2/1B2p3/1b2P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 1' },
  { name: 'peça solta não é tática (só fica vermelha no tabuleiro)', fen: '6k1/5ppp/8/4n3/8/8/5PPP/4R1K1 w - - 0 1', attackOnly: true },
  { name: 'recaptura não é peça pendurada', fen: START_FEN, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6'] },
  { name: 'garfo falso: a casa do garfo é coberta pelo bispo', fen: 'rb2k3/8/8/1N6/8/8/4P3/4K3 w - - 0 1' },
  { name: 'Italiana tranquila', fen: START_FEN, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6'] },
  { name: 'Siciliana tranquila', fen: START_FEN, moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'] },
];

describe('cartas de ataque: positivos', () => {
  for (const p of POSITIVES) {
    it(p.name, () => {
      const r = analyze(p.fen, []);
      expect(r.attack, 'deveria haver tática').not.toBeNull();
      const got = ids(r.attack);
      for (const e of p.expect) expect(got, `temas: ${got.join(', ')} linha: ${r.attack!.line.join(' ')}`).toContain(e);
      if (p.firstMove) expect(r.attack!.line[0]).toBe(p.firstMove);
      if (p.line) expect(r.attack!.line).toEqual(p.line);
      expect(r.attack!.gain).toBeGreaterThanOrEqual(GAIN_THRESHOLD);
      // Linha curta para os fantasmas (até cerca de 4 meios-lances, mate em 2 tem 3)
      expect(r.attack!.line.length).toBeLessThanOrEqual(5);
    });
  }
});

describe('sem falso alerta: negativos', () => {
  for (const n of NEGATIVES) {
    it(n.name, () => {
      const r = analyze(n.fen, n.moves ?? []);
      expect(r.attack, `alerta indevido: ${ids(r.attack).join(', ')} ${r.attack?.line.join(' ')}`).toBeNull();
      if (!n.attackOnly) expect(r.defense, `ameaça indevida: ${ids(r.defense).join(', ')} ${r.defense?.line.join(' ')}`).toBeNull();
    });
  }
});

// Limitações conhecidas: falsos alertas que só uma busca mais funda (ou Stockfish) evita.
// Ficam registradas como "a corrigir": o teste passa a falhar quando forem resolvidas, para remover daqui.
describe('limitações conhecidas', () => {
  it.fails('Cf2+ Rxd2 Cxh1: ganho de 170 desfeito por contra-ataque a 8+ meios-lances', () => {
    const r = analyze('bBR5/3p3p/4pkp1/1p2N3/3Pn2P/3K4/3bPPP1/5B1R b - - 2 22', []);
    expect(r.attack).toBeNull();
  });
});

describe('cartas de defesa (ameaças do adversário)', () => {
  it('peça própria solta não vira carta de defesa', () => {
    const r = analyze('4r1k1/5ppp/8/4N3/8/8/5PPP/6K1 w - - 0 1', []);
    expect(r.attack).toBeNull();
    expect(r.defense).toBeNull();
  });

  it('partida real: dama em h1 crava o cavalo de g1 no rei (ameaça Qxg1+)', () => {
    const moves = ['e2e4', 'g8f6', 'b1c3', 'b8c6', 'f1c4', 'f6e4', 'c3e4', 'd7d5', 'c4d5', 'd8d5', 'e4c3', 'd5g2', 'd2d4', 'g2h1'];
    const r = analyze(START_FEN, moves);
    expect(ids(r.defense)).toEqual(expect.arrayContaining(['pin']));
    const pin = r.defense!.themes.find((t) => t.id === 'pin')!;
    expect(pin.key).toBe('g1');
    expect(pin.targets).toEqual(['h1', 'e1']);
    // Pegar o peão de f2 depois não é desvio: só ruído
    expect(ids(r.defense)).not.toContain('deflection');
  });

  it('avisa garfo que o adversário ameaça', () => {
    const r = analyze('4k3/7p/8/8/3n4/8/7P/R3K3 w - - 0 1', []);
    expect(ids(r.defense)).toContain('fork');
    expect(r.defense?.line[0]).toBe('d4c2');
  });

  it('avisa ameaça de mate de corredor', () => {
    const r = analyze('3r2k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', []);
    expect(ids(r.defense)).toEqual(expect.arrayContaining(['mate', 'backRankMate']));
  });

  it('não avisa quando a ameaça já está defendida', () => {
    const r = analyze('4r1k1/5ppp/8/4N3/3P4/8/5PPP/6K1 w - - 0 1', []);
    expect(r.defense).toBeNull();
  });
});
