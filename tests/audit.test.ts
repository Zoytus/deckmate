/**
 * Auditoria de falsos alertas (lenta; rode com AUDIT=1).
 * Gera partidas variadas do motor fraco (muitos erros = muitas táticas), analisa cada posição
 * e confere cada carta com uma busca bem mais funda. Carta que a busca funda não confirma = falso alerta.
 */
import { Position, moveToUci, START_FEN } from '../src/core/board';
import { Searcher } from '../src/engine/search';
import { analyze, confirmFirstMove, type TacticReport } from '../src/tactics/analyze';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUN = env.AUDIT === '1';
const GAMES = Number(env.AUDIT_GAMES ?? 12);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe.skipIf(!RUN)('auditoria de falsos alertas', () => {
  it('cartas confirmadas por busca mais funda', () => {
    const rand = rng(7);
    const positions: string[][] = [];
    for (let g = 0; g < GAMES; g++) {
      const pos = new Position(START_FEN);
      const moves: string[] = [];
      const s = new Searcher();
      for (let ply = 0; ply < 70; ply++) {
        const legal = pos.legalMoves();
        if (!legal.length || pos.isRepetition() || pos.isInsufficientMaterial()) break;
        let m: number;
        if (ply < 6 || rand() < 0.15) m = legal[Math.floor(rand() * legal.length)];
        else m = s.search(pos, { depth: 2 }).bestMove;
        pos.make(m);
        moves.push(moveToUci(m));
        if (ply >= 8 && ply % 2 === 0) positions.push([...moves]);
      }
    }

    let flagged = 0;
    let confirmed = 0;
    const failures: string[] = [];
    const themeCount: Record<string, number> = {};
    const check = (r: TacticReport | null, label: string, moves: string[]) => {
      if (!r) return;
      flagged++;
      for (const t of r.themes) themeCount[t.id] = (themeCount[t.id] ?? 0) + 1;
      // O lance mostrado na carta ainda ganha contra a melhor defesa numa busca bem mais funda?
      if (confirmFirstMove(START_FEN, moves, r.side, r.line[0], 9, 2_000_000)) confirmed++;
      else failures.push(`${label} ${r.themes.map((t) => t.id).join(',')} ${r.line.join(' ')} | ${moves.join(' ')}`);
    };

    for (const moves of positions) {
      const r = analyze(START_FEN, moves);
      check(r.attack, 'ataque', moves);
      check(r.defense, 'defesa', moves);
    }
    console.log(`posições: ${positions.length}, cartas: ${flagged}, confirmadas: ${confirmed}`);
    console.log('temas:', JSON.stringify(themeCount));
    if (failures.length) console.log('não confirmadas:\n' + failures.join('\n'));
    expect(confirmed / Math.max(1, flagged)).toBeGreaterThanOrEqual(0.97);
  }, 1_200_000);
});
