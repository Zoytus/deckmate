/**
 * Avaliação com quebra-cabeças reais do lichess (domínio público), por tema.
 * Rodar: PUZZLES=1 npx vitest run tests/puzzles.test.ts
 * Ataque: a posição do quebra-cabeça, quem joga tem a tática.
 * Defesa: a mesma posição com a vez do outro lado; a carta de defesa deve avisar a mesma ameaça.
 */
import raw from './fixtures/puzzles.json?raw';
import { analyze, type TacticReport } from '../src/tactics/analyze';
import { Position } from '../src/core/board';
import type { TacticId } from '../src/tactics/cards';

interface Puzzle { id: string; angle: string; fen: string; solution: string[]; themes: string[]; rating: number }

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const run = env.PUZZLES === '1';

// Tema do lichess -> cartas que contam como acerto
const MAP: Record<string, TacticId[]> = {
  fork: ['fork'], pin: ['pin'], skewer: ['skewer'],
  discoveredAttack: ['discoveredAttack', 'discoveredCheck'], discoveredCheck: ['discoveredCheck'], doubleCheck: ['doubleCheck'],
  deflection: ['deflection'], attraction: ['attraction'], capturingDefender: ['removeDefender'],
  backRankMate: ['backRankMate', 'mate'], mateIn1: ['mate'], mateIn2: ['mate'], promotion: ['promotion'],
  trappedPiece: ['trappedPiece'], hangingPiece: [],
};

function flip(fen: string): string | null {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  const f = p.join(' ');
  const pos = new Position(fen);
  return pos.inCheck() ? null : f; // quem joga em xeque: passar a vez deixaria a posição ilegal
}

const ids = (r: TacticReport | null) => (r ? r.themes.map((t) => t.id) : []);

describe.skipIf(!run)('quebra-cabeças do lichess', () => {
  it('avaliação por tema', () => {
    const all: Puzzle[] = JSON.parse(raw);
    const rows: string[] = [];
    const misses: string[] = [];
    const angles = [...new Set(all.map((p) => p.angle))];
    let tot = 0, totA = 0, totFirst = 0, totTheme = 0, totD = 0, totDTheme = 0, totDn = 0;
    for (const angle of angles) {
      const ps = all.filter((p) => p.angle === angle);
      let a = 0, first = 0, theme = 0, d = 0, dTheme = 0, dn = 0;
      for (const p of ps) {
        const want = MAP[angle] ?? [];
        // Todas as cartas que o lichess aceitaria para este quebra-cabeça
        const accept = new Set<TacticId>(p.themes.flatMap((t) => MAP[t] ?? []));
        const r = analyze(p.fen, []).attack;
        const got = ids(r);
        if (r) a++;
        if (r && r.line[0] === p.solution[0]) first++;
        // Acerto: alguma carta nossa corresponde a algum tema que o lichess marcou no quebra-cabeça
        const hit = want.length === 0 ? !!r : got.some((g) => accept.has(g));
        if (hit) theme++;
        if (!hit) misses.push(`ATQ ${angle} ${p.id} r${p.rating} sol=${p.solution.slice(0, 3).join(' ')} lichess=[${p.themes.join(',')}] nosso=[${got.join(',')}] ${r?.line.join(' ') ?? '-'} aceitos=[${[...accept].join(',')}]`);
        const ff = flip(p.fen);
        if (ff) {
          dn++;
          const dr = analyze(ff, []).defense;
          const dg = ids(dr);
          if (dr) d++;
          const dh = want.length === 0 ? !!dr : dg.some((g) => accept.has(g));
          if (dh) dTheme++;
        }
      }
      tot += ps.length; totA += a; totFirst += first; totTheme += theme; totD += d; totDTheme += dTheme; totDn += dn;
      rows.push(`${angle.padEnd(18)} n=${String(ps.length).padStart(2)}  ataque=${a}  lance=${first}  tema=${theme}  | defesa n=${dn} acende=${d} tema=${dTheme}`);
    }
    rows.push(`TOTAL n=${tot} ataque=${totA} lance=${totFirst} tema=${totTheme} | defesa n=${totDn} acende=${totD} tema=${totDTheme}`);
    console.log(rows.join('\n'));
    console.log(misses.join('\n'));
  }, 3_600_000);
});
