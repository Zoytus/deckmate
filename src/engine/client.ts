import type { BotLevel, EngineRequest, EngineResponse, TacticsResponse } from './engine.worker';

/**
 * Cliente do motor. Usa dois Web Workers: um para os lances do computador e outro para a
 * análise de táticas, assim um não espera o outro e a interface não trava.
 */
export class EngineClient {
  private moveWorker: Worker;
  private tacticsWorker: Worker;
  private nextId = 1;
  private pending = new Map<number, (r: unknown) => void>();

  constructor() {
    const make = () => {
      const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number }>) => {
        const cb = this.pending.get(e.data.id);
        if (cb) {
          this.pending.delete(e.data.id);
          cb(e.data);
        }
      };
      return w;
    };
    this.moveWorker = make();
    this.tacticsWorker = make();
  }

  private send<T>(w: Worker, req: Omit<EngineRequest, 'id'>): Promise<T> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve as (r: unknown) => void);
      w.postMessage({ ...req, id });
    });
  }

  analyse(startFen: string, moves: string[], depth: number, timeMs?: number, level?: BotLevel): Promise<EngineResponse> {
    return this.send(this.moveWorker, { kind: 'move', startFen, moves, depth, timeMs, level });
  }

  tactics(startFen: string, moves: string[]): Promise<TacticsResponse> {
    return this.send(this.tacticsWorker, { kind: 'tactics', startFen, moves, depth: 0 });
  }
}
