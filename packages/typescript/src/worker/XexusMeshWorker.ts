// ==============================================================================
// XEXUS MESH WORKER (packages/typescript/src/worker/XexusMeshWorker.ts)
// System: Xexus Mesh Engine | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import * as net from 'net';
import { XexusFrame, XexusWorkerHandler, XexusModifiers } from '../types';
import { validateMatrixRequest, XexusModifierConflictError, VALIDATOR_MAP } from '../validation';

function getMeshPipe(endpoint?: string): { host: string; port: number } {
  const envUrl = typeof process !== 'undefined' && process.env ? process.env.XEXUS_MESH_URL : undefined;
  const target = endpoint || envUrl || "localhost:4222";
  const [host, portStr] = target.replace(/^[a-z]+:\/\/+/, "").split(":");
  return { host: host || "localhost", port: portStr ? parseInt(portStr, 10) : 4222 };
}

class XexusMeshLink {
  private link: net.Socket;
  constructor() {
    this.link = new net.Socket();
  }
  connect(port: number, host: string, cb: () => void): void {
    this.link.connect(port, host, cb);
  }
  write(data: string): void {
    this.link.write(data);
  }
  on(event: string, cb: (...args: any[]) => void): void {
    this.link.on(event, cb);
  }
  destroy(): void {
    this.link.destroy();
  }
}

export class XexusMeshWorker {
  private config: { host: string; port: number };
  private serviceKey?: string;
  private client: XexusMeshLink | null = null;
  private handlers = new Map<string, XexusWorkerHandler>();
  private isConnected = false;

  constructor(endpoint?: string, serviceKey?: string) {
    this.config = getMeshPipe(endpoint);
    this.serviceKey = serviceKey || (typeof process !== 'undefined' && process.env ? process.env.XEXUS_SERVICE_KEY : undefined);
  }

  /**
   * Registers a worker handler for a given matrix path.
   * Injects synchronous validation against ValidatorMap. If intent or modifiers violate schema rules,
   * throws synchronous XexusModifierConflictError immediately (Fail-Fast).
   */
  handle(path: string, handler: XexusWorkerHandler, options?: { intent?: string; modifiers?: XexusModifiers }): this {
    if (options) {
      validateMatrixRequest(options.intent || "call", options.modifiers, 'worker');
    }
    this.handlers.set(path, handler);
    return this;
  }

  /**
   * Broadcasts an event pulse across the internal Mesh Engine.
   * Injects synchronous validation against ValidatorMap. If intent or modifiers violate schema rules,
   * throws synchronous XexusModifierConflictError immediately (Fail-Fast).
   */
  async emit(channel: string, payload: any, modifiers?: XexusModifiers): Promise<void> {
    if (modifiers) {
      validateMatrixRequest("emit", modifiers, 'worker');
    }
    if (!this.client || !this.isConnected) return;
    const frame: XexusFrame = {
      intent: "emit",
      path: channel,
      payload,
      headers: { "x-xexus-intent": "emit" }
    };
    this.client.write(JSON.stringify(frame) + "\n");
  }

  start(): void {
    this.client = new XexusMeshLink();

    this.client.connect(this.config.port, this.config.host, () => {
      this.isConnected = true;
      // Register worker subscriptions
      for (const path of this.handlers.keys()) {
        const frame: XexusFrame = {
          intent: "listen",
          path,
          payload: {},
          headers: { "x-xexus-intent": "listen" }
        };
        this.client!.write(JSON.stringify(frame) + "\n");
      }
    });

    this.client.on('data', async (data) => {
      const lines = data.toString().split("\n");
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const frame: XexusFrame = JSON.parse(line);
          const handler = this.handlers.get(frame.path);
          if (handler) {
            const result = await handler(frame.payload, frame);
            if (frame.replyChannel && this.client) {
              const replyFrame: XexusFrame = {
                intent: "reply",
                path: frame.replyChannel,
                payload: result,
                headers: { "x-xexus-intent": "reply" },
                correlationToken: frame.correlationToken
              };
              this.client.write(JSON.stringify(replyFrame) + "\n");
            }
          }
        } catch {
          // Drop corrupted frame
        }
      }
    });

    this.client.on('close', () => {
      this.isConnected = false;
      setTimeout(() => this.start(), 2000);
    });

    this.client.on('error', () => {
      // [XexusWorker] Mesh link disconnected. Reconnecting...
    });
  }

  stop(): void {
    if (this.client) {
      this.client.destroy();
      this.client = null;
    }
  }
}
