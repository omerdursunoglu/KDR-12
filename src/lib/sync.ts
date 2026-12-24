import type { AppRole, LatencyStats, LiveDrillSnapshot, SessionReport, TriggerSource } from '../types';

export interface RemoteTriggerPayload {
  source: TriggerSource;
  eventTimestamp: number; // In synchronized server time domain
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

export class RoomSyncClient {
  private ws: WebSocket | null = null;
  private roomId: string;
  private role: AppRole;
  private callbacks: SyncCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private closedByUser = false;
  private rttHistory: number[] = [];
  private offsetHistory: number[] = [];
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
    this.openSocket();
  }

  public setRoom(roomId: string) {
    const clean =
      roomId
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8) || 'KDR1';
    if (clean === this.roomId && this.ws?.readyState === WebSocket.OPEN) return;
    this.roomId = clean;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.send({ type: 'join', roomId: this.roomId, role: this.role });
    }
  }

  public getSynchronizedNow() {
    return Date.now() + this.latency.offsetMs;
  }

  private openSocket() {
    if (this.closedByUser || typeof window === 'undefined') return;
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

        if (msg.type === 'pong') {
          const tClient = Number(msg.tClient);
          const tServer = Number(msg.tServer);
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
          // Median offset resists outliers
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

  private sendPing() {
    this.send({ type: 'ping', id: Math.random().toString(36).slice(2, 8), tClient: Date.now() });
  }

  private send(data: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  public sendDrillState(state: LiveDrillSnapshot) {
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
    this.send({ type: 'session:report', report });
  }

  public disconnect() {
    this.closedByUser = true;
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
  }
}
