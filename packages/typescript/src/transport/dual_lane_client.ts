// Dual-Lane Socket Multiplexer:
// Lane 1 (Control/Realtime) for payloads < 4 KB
// Lane 2 (Bulk Data) spawned on-demand for payloads >= 4 KB, auto-closed after 15s idle

export const CONTROL_LANE_THRESHOLD_BYTES = 4096;
export const BULK_LANE_IDLE_TIMEOUT_MS = 15000;

export interface TransportSocket {
  send(data: string | Uint8Array): void;
  close(): void;
  readonly readyState: number;
}

export type SocketFactory = (lane: 'control' | 'bulk') => Promise<TransportSocket>;

export class DualLaneClient {
  private factory: SocketFactory;
  private controlSocket: TransportSocket | null = null;
  private bulkSocket: TransportSocket | null = null;
  private bulkIdleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(factory: SocketFactory) {
    this.factory = factory;
  }

  async ensureControlLane(): Promise<TransportSocket> {
    if (this.controlSocket && this.controlSocket.readyState === 1) {
      return this.controlSocket;
    }
    this.controlSocket = await this.factory('control');
    return this.controlSocket;
  }

  private async ensureBulkLane(): Promise<TransportSocket> {
    if (this.bulkSocket && this.bulkSocket.readyState === 1) {
      this.resetBulkIdleTimer();
      return this.bulkSocket;
    }
    this.bulkSocket = await this.factory('bulk');
    this.resetBulkIdleTimer();
    return this.bulkSocket;
  }

  private resetBulkIdleTimer(): void {
    if (this.bulkIdleTimer) {
      clearTimeout(this.bulkIdleTimer);
    }
    this.bulkIdleTimer = setTimeout(() => {
      if (this.bulkSocket) {
        try {
          this.bulkSocket.close();
        } catch {
          // ignore
        }
        this.bulkSocket = null;
      }
      this.bulkIdleTimer = null;
    }, BULK_LANE_IDLE_TIMEOUT_MS);
  }

  async send(payload: string | Uint8Array): Promise<'control' | 'bulk'> {
    const byteLength =
      typeof payload === 'string' ? new TextEncoder().encode(payload).byteLength : payload.byteLength;

    if (byteLength < CONTROL_LANE_THRESHOLD_BYTES) {
      const sock = await this.ensureControlLane();
      sock.send(payload);
      return 'control';
    }

    const bulk = await this.ensureBulkLane();
    bulk.send(payload);
    return 'bulk';
  }

  hasActiveBulkLane(): boolean {
    return Boolean(this.bulkSocket && this.bulkSocket.readyState === 1);
  }

  closeAll(): void {
    if (this.bulkIdleTimer) {
      clearTimeout(this.bulkIdleTimer);
      this.bulkIdleTimer = null;
    }
    if (this.controlSocket) {
      this.controlSocket.close();
      this.controlSocket = null;
    }
    if (this.bulkSocket) {
      this.bulkSocket.close();
      this.bulkSocket = null;
    }
  }
}

