import { Position, moveToUci } from '../core/board';
import { Searcher } from './search';
import { weakSearch, lastTeach, type BotLevel } from './weak';
import { analyze, attackOnly, carryFrom, type AnalysisResult, type Carry } from '../tactics/analyze';

export interface EngineRequest {
  id: number;
  kind: 'move' | 'tactics';
  startFen: string;
  moves: string[];
  depth: number;
  timeMs?: number;
  level?: BotLevel;
}

export type { BotLevel };

export interface EngineResponse {
  id: number;
  bestUci: string | null;
  score: number;
  pv: string[];
  depth: number;
  nodes: number;
  mateIn: number | null;
  ms: number;
  teach?: { traps: number; tried: number; found: boolean } | null;
}

export interface TacticsResponse {
  id: number;
  result: AnalysisResult;
  ms: number;
}

const searcher = new Searcher();

// Análises já feitas, para levar as táticas de uma posição à seguinte (os dois jogadores veem a mesma coisa)
const cache = new Map<string, AnalysisResult>();
function tactics(startFen: string, moves: string[], depthLeft = 1): AnalysisResult {
  const key = startFen + '|' + moves.join(' ');
  const hit = cache.get(key);
  if (hit) return hit;
  let carry: Carry | undefined;
  if (moves.length && depthLeft > 0) carry = carryFrom(tactics(startFen, moves.slice(0, -1), depthLeft - 1));
  else if (moves.length) {
    const prev = cache.get(startFen + '|' + moves.slice(0, -1).join(' '));
    if (prev) carry = carryFrom(prev);
  }
  const r = analyze(startFen, moves, {}, carry);
  if (cache.size > 400) cache.delete(cache.keys().next().value as string);
  cache.set(key, r);
  return r;
}

self.onmessage = (e: MessageEvent<EngineRequest>) => {
  const req = e.data;
  const t0 = performance.now();
  if (req.kind === 'tactics') {
    const result = tactics(req.startFen, req.moves);
    const res: TacticsResponse = { id: req.id, result, ms: Math.round(performance.now() - t0) };
    (self as unknown as Worker).postMessage(res);
    return;
  }
  const pos = new Position(req.startFen);
  pos.playUci(req.moves);
  const r = req.level && req.level !== 'hard' ? weakSearch(searcher, pos, req.level, Math.random,
    // Confere com o mesmo analisador das cartas: depois desse lance o jogador tem uma tática de verdade
    (uci) => !!attackOnly(req.startFen, [...req.moves, uci]),
    performance.now() + Math.min(req.timeMs ?? 2200, 2200)) : searcher.search(pos, { depth: req.depth, timeMs: req.timeMs });
  const res: EngineResponse = {
    id: req.id,
    bestUci: r.bestMove ? moveToUci(r.bestMove) : null,
    score: r.score,
    pv: r.pv.map(moveToUci),
    depth: r.depth,
    nodes: r.nodes,
    mateIn: r.mateIn,
    ms: Math.round(performance.now() - t0),
    teach: req.level && req.level !== 'hard' ? lastTeach : null,
  };
  (self as unknown as Worker).postMessage(res);
};
