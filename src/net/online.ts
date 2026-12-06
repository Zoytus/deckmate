/**
 * Partida online entre dois navegadores (PeerJS / WebRTC).
 * O servidor público do PeerJS só apresenta os dois jogadores; os lances vão direto de um navegador ao outro.
 * O anfitrião é a fonte da verdade: manda o estado completo quando o amigo entra ou quando algo diverge.
 */
import Peer, { type DataConnection } from 'peerjs';

export type Color = 'w' | 'b';

export type NetMsg =
  | { t: 'sync'; moves: string[]; hostColor: Color; tc?: string }
  | { t: 'move'; uci: string; n: number; ms?: number }
  | { t: 'syncReq' }
  | { t: 'resign'; color: Color }
  | { t: 'timeout'; color: Color };

export type NetStatus = 'abrindo' | 'aguardando' | 'conectando' | 'conectado' | 'desconectado' | 'erro';

const PREFIX = 'deckmate-v1-';
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newRoomCode(): string {
  let s = '';
  const r = crypto.getRandomValues(new Uint8Array(6));
  for (const b of r) s += ALPHABET[b % ALPHABET.length];
  return s;
}

export interface RoomEvents {
  status(s: NetStatus, detail?: string): void;
  message(m: NetMsg): void;
  /** Só no anfitrião: um amigo acabou de conectar (mandar o estado). */
  joined?(): void;
}

export class OnlineRoom {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private closed = false;
  private retries = 0;

  constructor(readonly role: 'host' | 'guest', readonly code: string, private ev: RoomEvents) {}

  start(): void {
    this.ev.status(this.role === 'host' ? 'abrindo' : 'conectando');
    const peer = this.role === 'host' ? new Peer(PREFIX + this.code) : new Peer();
    this.peer = peer;
    peer.on('open', () => {
      this.retries = 0;
      if (this.role === 'host') this.ev.status('aguardando');
      else this.connect();
    });
    peer.on('connection', (c) => {
      if (this.role !== 'host') { c.close(); return; }
      // Um amigo novo (ou o mesmo, voltando) substitui a conexão anterior
      if (this.conn && this.conn.open) this.conn.close();
      this.bind(c);
    });
    peer.on('disconnected', () => {
      if (!this.closed) { try { peer.reconnect(); } catch { /* tenta de novo abaixo */ } }
    });
    peer.on('error', (err: Error & { type?: string }) => {
      if (this.closed) return;
      if (err.type === 'unavailable-id' && this.role === 'host' && this.retries < 6) {
        // O servidor ainda guarda o código de uma aba recarregada; espera e tenta de novo
        this.retries++;
        peer.destroy();
        setTimeout(() => this.start(), 2500);
        return;
      }
      if (err.type === 'peer-unavailable') { this.ev.status('erro', 'Sala não encontrada. Confira o link ou peça um novo ao seu amigo.'); return; }
      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        this.ev.status('erro', 'Sem conexão com o servidor de salas. Verifique a internet.');
        return;
      }
      this.ev.status('erro', err.message);
    });
  }

  private connect(): void {
    if (!this.peer || this.closed) return;
    this.bind(this.peer.connect(PREFIX + this.code, { reliable: true }));
  }

  private bind(c: DataConnection): void {
    this.conn = c;
    c.on('open', () => {
      if (this.conn !== c) return;
      this.ev.status('conectado');
      if (this.role === 'host') this.ev.joined?.();
    });
    c.on('data', (d) => { if (this.conn === c) this.ev.message(d as NetMsg); });
    c.on('close', () => {
      if (this.conn !== c || this.closed) return;
      this.conn = null;
      this.ev.status(this.role === 'host' ? 'aguardando' : 'desconectado');
    });
    c.on('error', () => { /* o close trata */ });
  }

  /** Convidado: tenta de novo após queda. */
  reconnect(): void {
    if (this.role === 'guest' && !this.closed) { this.ev.status('conectando'); this.connect(); }
  }

  get connected(): boolean {
    return !!this.conn?.open;
  }

  send(m: NetMsg): void {
    if (this.conn?.open) this.conn.send(m);
  }

  close(): void {
    this.closed = true;
    try { this.conn?.close(); } catch { /* nada */ }
    this.peer?.destroy();
    this.peer = null;
    this.conn = null;
  }

  link(): string {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('sala', this.code);
    return u.toString();
  }
}
