import type { DataConnection, Peer } from 'peerjs';
import type { AppRole, LatencyStats, LiveDrillSnapshot, SessionReport, TriggerSource } from '../types';

export interface RemoteTriggerPayload {
  source: TriggerSource;
  eventTimestamp: number; // In synchronized server/host time domain
  rawClientTimestamp: number;
  rttMs: number | null;
  jitterMs: number | null;
  peakDb: number | null;
  outcomeOverride?: 'hit' | 'manual_miss';
}

export interface RemoteCommandPayload {
  command: 'start' | 'stop' | 'reset' | 'select_drill' | 'set_mode' | 'configure' | 'dismiss' | 'retry';
  drillId?: string;
  inputMode?: 'dry_fire' | 'touch';
  speed?: number;
  volume?: number;
  flow?: number;
  limit?: number;
  sound?: boolean;
}

interface SyncCallbacks {
  onPresence?: (info: { hostConnected: boolean; remoteCount: number; roomId: string }) => void;
  onDrillState?: (state: LiveDrillSnapshot) => void;
  onTrigger?: (payload: RemoteTriggerPayload) => void;
  onCommand?: (payload: RemoteCommandPayload) => void;
  onReport?: (report: SessionReport) => void;
  onLatency?: (stats: LatencyStats) => void;
}

const HOST_PEER_PREFIX = 'kdr12-host-';
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function isStaticHost(hostname: string) {
  return (
    hostname.endsWith('.github.io') ||
    hostname.endsWith('.pages.dev') ||
    hostname.endsWith('.netlify.app') ||
    hostname.endsWith('.vercel.app')
  );
}

export class RoomSyncClient {
  private ws: WebSocket | null = null;
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private remoteConns = new Set<DataConnection>();
  private mode: 'ws' | 'p2p' | null = null;
  private roomId: string;
  private role: AppRole;
  private callbacks: SyncCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private closedByUser = false;
  private rttHistory: number[] = [];
  private offsetHistory: number[] = [];
  private lastState: LiveDrillSnapshot | null = null;
  private lastReport: SessionReport | null = null;
  public latency: LatencyStats = {
    connected: false,
    rttMs: null,
    jitterMs: null,
    offsetMs: 0,
    samples: 0,
  };

  constructor(roomId: string, role: AppRole, callbacks: SyncCallbacks) {
    this.roomId = roomId.toUpperCase();
    this.role = role;
    this.callbacks = callbacks;
  }

  public connect() {
    this.closedByUser = false;
    void this.startTransport();
  }

  private async startTransport() {
    if (this.closedByUser || typeof window === 'undefined') return;
    if (isStaticHost(window.location.hostname)) {
      await this.openPeer();
      return;
    }
    // Probe local Node server (/api/info); if absent (e.g. static host / vite preview), fall back to WebRTC P2P.
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch(`${import.meta.env.BASE_URL}api/info`, {
        signal: ctrl.signal,
        cache: 'no-store',
      }).catch(() => fetch('/api/info', { signal: ctrl.signal, cache: 'no-store' }));
      window.clearTimeout(timer);
      if (res && res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        this.openSocket();
        return;
      }
    } catch {
      // fall through to P2P
    }
    await this.openPeer();
  }

  public setRoom(roomId: string) {
    const clean =
      roomId
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8) || 'KDR1';
    if (clean === this.roomId && (this.ws?.readyState === WebSocket.OPEN || this.peer?.open)) return;
    this.roomId = clean;
    if (this.mode === 'ws' && this.ws?.readyState === WebSocket.OPEN) {
      this.send({ type: 'join', roomId: this.roomId, role: this.role });
    } else if (this.mode === 'p2p') {
      this.cleanupPeer();
      void this.openPeer();
    }
  }

  public getSynchronizedNow() {
    return Date.now() + this.latency.offsetMs;
  }

  private recordPong(tClient: number, tServer: number) {
    const now = Date.now();
    const rtt = Math.max(0, now - tClient);
    const offset = tServer - (tClient + rtt / 2);

    this.rttHistory.push(rtt);
    if (this.rttHistory.length > 10) this.rttHistory.shift();
    this.offsetHistory.push(offset);
    if (this.offsetHistory.length > 10) this.offsetHistory.shift();

    const avgRtt = this.rttHistory.reduce((a, b) => a + b, 0) / this.rttHistory.length;
    const jitter =
      this.rttHistory.length > 1
        ? Math.sqrt(
            this.rttHistory.reduce((sum, v) => sum + (v - avgRtt) ** 2, 0) / this.rttHistory.length,
          )
        : 0;
    const sortedOffsets = [...this.offsetHistory].sort((a, b) => a - b);
    const medOffset = sortedOffsets[Math.floor(sortedOffsets.length / 2)];

    this.latency = {
      connected: true,
      rttMs: Math.round(avgRtt * 10) / 10,
      jitterMs: Math.round(jitter * 10) / 10,
      offsetMs: Math.round(medOffset),
      samples: this.rttHistory.length,
    };
    this.callbacks.onLatency?.(this.latency);
  }

  private handleMessage(msg: Record<string, unknown>, reply?: (data: unknown) => void) {
    if (msg.type === 'ping') {
      reply?.({
        type: 'pong',
        id: msg.id,
        tClient: msg.tClient,
        tServer: Date.now(),
      });
      return;
    }

    if (msg.type === 'pong') {
      this.recordPong(Number(msg.tClient), Number(msg.tServer));
      return;
    }

    if (msg.type === 'joined') {
      if (msg.lastState) this.callbacks.onDrillState?.(msg.lastState as LiveDrillSnapshot);
      if (msg.lastReport) this.callbacks.onReport?.(msg.lastReport as SessionReport);
      return;
    }

    if (msg.type === 'presence') {
      this.callbacks.onPresence?.({
        hostConnected: Boolean(msg.hostConnected),
        remoteCount: Number(msg.remoteCount || 0),
        roomId: String(msg.roomId || this.roomId),
      });
      return;
    }

    if (msg.type === 'drill:state' && msg.state) {
      this.callbacks.onDrillState?.(msg.state as LiveDrillSnapshot);
      return;
    }

    if (msg.type === 'trigger:event' && msg.payload) {
      this.callbacks.onTrigger?.(msg.payload as RemoteTriggerPayload);
      return;
    }

    if (msg.type === 'remote:command' && msg.payload) {
      this.callbacks.onCommand?.(msg.payload as RemoteCommandPayload);
      return;
    }

    if (msg.type === 'session:report' && msg.report) {
      this.callbacks.onReport?.(msg.report as SessionReport);
    }
  }

  private openSocket() {
    if (this.closedByUser || typeof window === 'undefined') return;
    this.mode = 'ws';
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.latency = { ...this.latency, connected: true };
        this.callbacks.onLatency?.(this.latency);
        this.send({ type: 'join', roomId: this.roomId, role: this.role });
        this.sendPing();
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.sendPing(), 2200);
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onclose = () => {
        this.latency = { ...this.latency, connected: false };
        this.callbacks.onLatency?.(this.latency);
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closedByUser) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.latency = { ...this.latency, connected: false };
      this.callbacks.onLatency?.(this.latency);
    }
  }

  private broadcastP2PPresence() {
    const msg = {
      type: 'presence',
      roomId: this.roomId,
      hostConnected: Boolean(this.peer && !this.peer.destroyed && this.peer.open),
      remoteCount: this.remoteConns.size,
      serverTime: Date.now(),
    };
    this.callbacks.onPresence?.({
      hostConnected: msg.hostConnected,
      remoteCount: msg.remoteCount,
      roomId: msg.roomId,
    });
    for (const conn of this.remoteConns) {
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore
        }
      }
    }
  }

  private async openPeer() {
    if (this.closedByUser || typeof window === 'undefined') return;
    this.mode = 'p2p';
    this.cleanupPeer();

    let PeerCtor: typeof Peer;
    try {
      const mod = await import('peerjs');
      PeerCtor = mod.Peer || mod.default;
    } catch {
      this.latency = { ...this.latency, connected: false };
      this.callbacks.onLatency?.(this.latency);
      return;
    }
    if (this.closedByUser) return;

    const peerId = this.role === 'host' ? `${HOST_PEER_PREFIX}${this.roomId}` : undefined;
    const peer = peerId
      ? new PeerCtor(peerId, { config: { iceServers: ICE_SERVERS } })
      : new PeerCtor({ config: { iceServers: ICE_SERVERS } });
    this.peer = peer;

    const scheduleRetry = (ms = 2500) => {
      if (this.closedByUser) return;
      if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.closedByUser) void this.openPeer();
      }, ms);
    };

    const connectRemoteToHost = () => {
      if (this.closedByUser || !peer || peer.destroyed || this.role !== 'remote') return;
      if (this.hostConn?.open) return;
      const conn = peer.connect(`${HOST_PEER_PREFIX}${this.roomId}`, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        if (this.closedByUser) return;
        this.latency = { ...this.latency, connected: true };
        this.callbacks.onLatency?.(this.latency);
        this.callbacks.onPresence?.({
          hostConnected: true,
          remoteCount: 1,
          roomId: this.roomId,
        });
        this.sendPing();
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.sendPing(), 2000);
      });

      conn.on('data', (raw) => {
        const msg =
          typeof raw === 'string'
            ? (() => {
                try {
                  return JSON.parse(raw) as Record<string, unknown>;
                } catch {
                  return null;
                }
              })()
            : (raw as Record<string, unknown>);
        if (!msg) return;
        this.handleMessage(msg, (reply) => {
          if (conn.open) conn.send(reply);
        });
      });

      const handleDrop = () => {
        if (this.hostConn !== conn) return;
        this.hostConn = null;
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.latency = { ...this.latency, connected: false };
        this.callbacks.onLatency?.(this.latency);
        this.callbacks.onPresence?.({
          hostConnected: false,
          remoteCount: 0,
          roomId: this.roomId,
        });
        if (!this.closedByUser && peer.open) {
          if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(connectRemoteToHost, 2000);
        }
      };

      conn.on('close', handleDrop);
      conn.on('error', handleDrop);
    };

    peer.on('open', () => {
      if (this.closedByUser) return;
      if (this.role === 'host') {
        this.latency = { ...this.latency, connected: true };
        this.callbacks.onLatency?.(this.latency);
        this.broadcastP2PPresence();
      } else {
        connectRemoteToHost();
      }
    });

    peer.on('connection', (conn) => {
      if (this.role !== 'host') {
        conn.close();
        return;
      }
      conn.on('open', () => {
        if (this.closedByUser) {
          conn.close();
          return;
        }
        this.remoteConns.add(conn);
        conn.send({
          type: 'joined',
          roomId: this.roomId,
          role: 'remote',
          serverTime: Date.now(),
          lastState: this.lastState,
          lastReport: this.lastReport,
        });
        this.broadcastP2PPresence();
        this.sendPing();
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (this.remoteConns.size > 0) this.sendPing();
        }, 2200);
      });

      conn.on('data', (raw) => {
        const msg =
          typeof raw === 'string'
            ? (() => {
                try {
                  return JSON.parse(raw) as Record<string, unknown>;
                } catch {
                  return null;
                }
              })()
            : (raw as Record<string, unknown>);
        if (!msg) return;
        this.handleMessage(msg, (reply) => {
          if (conn.open) conn.send(reply);
        });
        // Relay trigger events and reports to any other connected remotes
        if (msg.type === 'session:report' && msg.report) {
          this.lastReport = msg.report as SessionReport;
        }
      });

      const dropRemote = () => {
        this.remoteConns.delete(conn);
        if (this.remoteConns.size === 0 && this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.broadcastP2PPresence();
      };
      conn.on('close', dropRemote);
      conn.on('error', dropRemote);
    });

    peer.on('disconnected', () => {
      if (this.closedByUser) return;
      if (this.role === 'host') {
        try {
          peer.reconnect();
        } catch {
          scheduleRetry();
        }
      }
    });

    peer.on('error', (err) => {
      if (this.closedByUser) return;
      if (this.role === 'remote' && err.type === 'peer-unavailable') {
        // Host not open yet or briefly offline; keep retrying quietly
        this.latency = { ...this.latency, connected: false };
        this.callbacks.onLatency?.(this.latency);
        this.callbacks.onPresence?.({
          hostConnected: false,
          remoteCount: 0,
          roomId: this.roomId,
        });
        if (peer.open) {
          if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(connectRemoteToHost, 2000);
        }
        return;
      }
      this.latency = { ...this.latency, connected: false };
      this.callbacks.onLatency?.(this.latency);
      scheduleRetry(3000);
    });
  }

  private cleanupPeer() {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.hostConn?.close();
    this.hostConn = null;
    for (const c of this.remoteConns) {
      try {
        c.close();
      } catch {
        // ignore
      }
    }
    this.remoteConns.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  private sendPing() {
    this.send({ type: 'ping', id: Math.random().toString(36).slice(2, 8), tClient: Date.now() });
  }

  private send(data: unknown) {
    if (this.mode === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(data));
      }
      return;
    }
    if (this.mode === 'p2p') {
      if (this.role === 'host') {
        for (const conn of this.remoteConns) {
          if (conn.open) {
            try {
              conn.send(data);
            } catch {
              // ignore
            }
          }
        }
      } else if (this.hostConn?.open) {
        try {
          this.hostConn.send(data);
        } catch {
          // ignore
        }
      }
    }
  }

  public sendDrillState(state: LiveDrillSnapshot) {
    this.lastState = state;
    this.send({ type: 'drill:state', state });
  }

  public sendTrigger(
    payload: Omit<RemoteTriggerPayload, 'eventTimestamp' | 'rawClientTimestamp' | 'rttMs' | 'jitterMs'>,
  ) {
    const raw = Date.now();
    this.send({
      type: 'trigger:event',
      payload: {
        ...payload,
        rawClientTimestamp: raw,
        eventTimestamp: raw + this.latency.offsetMs,
        rttMs: this.latency.rttMs,
        jitterMs: this.latency.jitterMs,
      } satisfies RemoteTriggerPayload,
    });
  }

  public sendCommand(payload: RemoteCommandPayload) {
    this.send({ type: 'remote:command', payload });
  }

  public sendReport(report: SessionReport) {
    this.lastReport = report;
    this.send({ type: 'session:report', report });
  }

  public disconnect() {
    this.closedByUser = true;
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
    this.cleanupPeer();
  }
}
