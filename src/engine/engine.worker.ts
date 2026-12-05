import { Position, moveToUci } from '../core/board';
import { Searcher } from './search';
import { analyze, type AnalysisResult } from '../tactics/analyze';

export interface EngineRequest {
  id: number;
  kind: 'move' | 'tactics';
  startFen: string;
  moves: string[];
  depth: number;
  timeMs?: number;
}

export interface EngineResponse {
  id: number;
  bestUci: string | null;
  score: number;
  pv: string[];
  depth: number;
  nodes: number;
  mateIn: number | null;
  ms: number;
}

export interface TacticsResponse {
  id: number;
  result: AnalysisResult;
  ms: number;
}

const searcher = new Searcher();

self.onmessage = (e: MessageEvent<EngineRequest>) => {
  const req = e.data;
  const t0 = performance.now();
  if (req.kind === 'tactics') {
    const result = analyze(req.startFen, req.moves);
    const res: TacticsResponse = { id: req.id, result, ms: Math.round(performance.now() - t0) };
    (self as unknown as Worker).postMessage(res);
    return;
  }
  const pos = new Position(req.startFen);
  pos.playUci(req.moves);
  const r = searcher.search(pos, { depth: req.depth, timeMs: req.timeMs });
  const res: EngineResponse = {
    id: req.id,
    bestUci: r.bestMove ? moveToUci(r.bestMove) : null,
    score: r.score,
    pv: r.pv.map(moveToUci),
    depth: r.depth,
    nodes: r.nodes,
    mateIn: r.mateIn,
    ms: Math.round(performance.now() - t0),
  };
  (self as unknown as Worker).postMessage(res);
};
