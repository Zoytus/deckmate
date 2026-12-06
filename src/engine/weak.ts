import { moveToUci, moveFlags, F_CAPTURE, type Position } from '../core/board';
import { Searcher, MATE_BOUND, type SearchResult } from './search';

export type BotLevel = 'easy' | 'medium' | 'hard';

/** Resumo da última tentativa de deixar tática (para diagnóstico). */
export let lastTeach: { traps: number; tried: number; found: boolean } | null = null;

const CFG = {
  // margin: quanto pior que o melhor um lance "normal" pode ser; teach: chance de deixar uma tática de propósito;
  // maxLoss: quanto o bot aceita perder num lance que deixa tática (centipeões); tries: lances testados no máximo
  easy: { margin: 120, teach: 1, maxLoss: 900, tries: 10 },
  medium: { margin: 40, teach: 0.8, maxLoss: 700, tries: 8 },
} as const;

/**
 * Bot mais fraco. Olha 2 meios-lances e sorteia entre os lances quase tão bons quanto o melhor.
 * De vez em quando escolhe de propósito um lance que deixa uma tática real para o jogador
 * (`leavesTactic` confere com o mesmo analisador das cartas), para as cartas terem o que mostrar.
 * Nunca ignora um mate seu nem entra num mate em 1.
 */
export function weakSearch(
  searcher: Searcher,
  pos: Position,
  level: Exclude<BotLevel, 'hard'>,
  rnd: () => number = Math.random,
  leavesTactic?: (uci: string) => boolean,
  deadline = Infinity,
): SearchResult {
  const cfg = CFG[level];
  const scored = pos.legalMoves().map((m) => ({ m, r: searcher.search(pos, { depth: 2, rootMoves: [m] }) }));
  if (!scored.length) return searcher.search(pos, { depth: 1 });
  scored.sort((a, b) => b.r.score - a.r.score);
  const best = scored[0].r.score;
  if (best > MATE_BOUND) return scored[0].r;
  if (leavesTactic && rnd() < cfg.teach) {
    // Lances que perdem material (o jogador ganha algo com um golpe), dentro do limite do nível:
    // do menos ruim para o pior, o primeiro que o analisador confirma como tática de carta
    const deep: { x: (typeof scored)[number]; d3: number; quiet: boolean }[] = [];
    for (const x of scored) {
      if (performance.now() > deadline) break;
      if (x.r.score < best - cfg.maxLoss - 300) continue;
      const r3 = searcher.search(pos, { depth: 3, rootMoves: [x.m] });
      // Resposta do jogador que não é captura (garfo, cravada, espetada, descoberto, xeque):
      // é o que vira carta; uma captura simples costuma ser só peça solta
      const reply = r3.pv[1];
      deep.push({ x, d3: r3.score, quiet: !!reply && !(moveFlags(reply) & F_CAPTURE) });
    }
    const best3 = Math.max(...deep.map((d) => d.d3));
    const traps = deep.filter((d) => best3 - d.d3 >= 80 && best3 - d.d3 <= cfg.maxLoss && d.d3 > -MATE_BOUND);
    traps.sort((a, b) => Number(b.quiet) - Number(a.quiet) || b.d3 - a.d3);
    let tried = 0;
    lastTeach = { traps: traps.length, tried: 0, found: false };
    for (const { x } of traps) {
      if (tried >= cfg.tries || performance.now() > deadline) break;
      tried++;
      lastTeach.tried = tried;
      if (leavesTactic(moveToUci(x.m))) { lastTeach.found = true; return x.r; }
    }
  } else lastTeach = null;
  const pool = scored.filter((x) => x.r.score >= best - cfg.margin && x.r.score > -MATE_BOUND);
  return (pool[Math.floor(rnd() * pool.length)] ?? scored[0]).r;
}
