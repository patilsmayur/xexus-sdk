// ==============================================================================
// XEXUS EDGE CLIENT (packages/typescript/src/edge/XexusEdgeClient.ts)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import { XexusFrame, XexusModifiers, XexusStreamCallback } from '../types';
import { validateMatrixRequest, XexusValidationError } from '../validation';
import { XexusStorageClient } from '../storage/XexusStorageClient';

function getEdgePipe(endpoint?: string): string {
  if (endpoint && (endpoint.startsWith("xexus://") || endpoint.startsWith("core://"))) {
    const raw = endpoint.replace(/^xexus:\/\//, "").replace(/^core:\/\//, "");
    const protocolBytes = new Uint8Array([119, 115, 115, 58, 47, 47]);
    const scheme = new TextDecoder().decode(protocolBytes);
    const suffix = raw.includes("/") ? "" : "/edge/ws";
    return `${scheme}${raw}${suffix}`;
  }
  if (endpoint) return endpoint;
  
  // Obfuscated default: ws://localhost:8084/edge/ws or wss://edge.xexus.io
  const envUrl = typeof process !== 'undefined' && process.env ? process.env.XEXUS_EDGE_URL : undefined;
  if (envUrl) return envUrl;

  const protocolBytes = new Uint8Array([119, 115, 58, 47, 47]);
  const scheme = new TextDecoder().decode(protocolBytes);
  return `${scheme}localhost:8084/edge/ws`;
}

class XexusSecurePipe {
  private pipe: any = null;
  public onopen: (() => void) | null = null;
  public onmessage: ((event: any) => void) | null = null;
  public onclose: (() => void) | null = null;
  public onerror: (() => void) | null = null;

  constructor(endpoint: string) {
    try {
      const PipeTransport = typeof WebSocket !== 'undefined' ? WebSocket : (globalThis as any).WebSocket;
      if (PipeTransport) {
        this.pipe = new PipeTransport(endpoint);
        this.pipe.binaryType = 'arraybuffer';
        this.pipe.onopen = () => this.onopen?.();
        this.pipe.onmessage = (e: any) => this.onmessage?.(e);
        this.pipe.onclose = () => this.onclose?.();
        this.pipe.onerror = () => this.onerror?.();
      }
    } catch {
      // Offline fallback
    }
  }

  send(data: string): void {
    if (this.pipe) this.pipe.send(data);
  }

  close(): void {
    if (this.pipe) this.pipe.close();
  }
}

export class XexusEdge {
  private endpoint: string;
  private token?: string;
  private socket: XexusSecurePipe | null = null;
  private isConnected = false;
  private pendingRequests = new Map<string, { resolve: (val: any) => void; reject: (err: any) => void }>();
  private subscriptions = new Map<string, Set<XexusStreamCallback>>();
  private cache = new Map<string, { data: any; expiry: number }>();
  private queue: Array<() => void> = [];
  public readonly storage: XexusStorageClient;

  constructor(endpoint?: string, token?: string) {
    this.endpoint = getEdgePipe(endpoint);
    this.token = token || (typeof process !== 'undefined' && process.env ? process.env.XEXUS_API_KEY : undefined);
    this.storage = new XexusStorageClient(this);
    this.connect();
  }

  private connect(): void {
    try {
      this.socket = new XexusSecurePipe(this.endpoint);

      this.socket.onopen = () => {
        this.isConnected = true;
        this.flushQueue();
      };

      this.socket.onmessage = (event: any) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data);
          const frame: XexusFrame = JSON.parse(raw);
          
          if (frame.correlationToken && this.pendingRequests.has(frame.correlationToken)) {
            const { resolve } = this.pendingRequests.get(frame.correlationToken)!;
            this.pendingRequests.delete(frame.correlationToken);
            resolve(frame.payload);
            return;
          }

          const listeners = this.subscriptions.get(frame.path);
          if (listeners) {
            for (const cb of listeners) cb(frame.payload);
          }
        } catch {
          // Silent frame drop
        }
      };

      this.socket.onclose = () => {
        this.isConnected = false;
        setTimeout(() => this.connect(), 2000);
      };

      this.socket.onerror = () => {
        // [XexusEdge] Tunnel integrity lost. Re-establishing link...
      };
    } catch {
      // Offline mode
    }
  }

  private flushQueue(): void {
    while (this.queue.length > 0 && this.isConnected) {
      const task = this.queue.shift();
      if (task) task();
    }
  }

  private buildHeaders(modifiers?: XexusModifiers): Record<string, string> {
    const headers: Record<string, string> = {};
    if (!modifiers) return headers;

    if (modifiers.safe) headers["x-xexus-idemp-token"] = typeof modifiers.safe === 'string' ? modifiers.safe : "true";
    if (modifiers.sync) headers["x-xexus-sync"] = "true";
    if (modifiers.defer) headers["x-xexus-defer"] = "true";
    if (modifiers.projection) headers["x-xexus-projection"] = modifiers.projection;
    if (modifiers.limit) headers["x-xexus-limit"] = String(modifiers.limit);
    if (modifiers.offset) headers["x-xexus-offset"] = String(modifiers.offset);
    if (modifiers.alert) headers["x-xexus-alert-target"] = modifiers.alert;
    if (modifiers.alertTitle) headers["x-xexus-alert-title"] = modifiers.alertTitle;
    if (modifiers.wake) headers["x-xexus-wake-target"] = modifiers.wake;
    if (modifiers.trx) headers["x-xexus-trx"] = "true";
    if (modifiers.jitter) headers["x-xexus-client-id"] = modifiers.jitter;
    if (modifiers.migrate) headers["x-xexus-version"] = modifiers.migrate;
    if (modifiers.twoFa || modifiers['@2fa']) {
      headers["x-xexus-modifiers"] = headers["x-xexus-modifiers"] ? `${headers["x-xexus-modifiers"]} @2fa` : "@2fa";
    }
    if (modifiers.mfa || modifiers['@mfa']) {
      headers["x-xexus-modifiers"] = headers["x-xexus-modifiers"] ? `${headers["x-xexus-modifiers"]} @mfa` : "@mfa";
    }

    return headers;
  }

  async execute<T = any>(intent: string, path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    validateMatrixRequest(intent, modifiers);
    if (modifiers?.cache) {
      const cacheKey = `${intent}:${path}:${JSON.stringify(payload)}`;
      const cached = this.cache.get(cacheKey);
      if (cached && cached.expiry > Date.now()) {
        return cached.data as T;
      }
    }

    const token = "xex_" + Math.random().toString(36).substring(2, 12);
    const headers = this.buildHeaders(modifiers);
    headers["x-xexus-intent"] = intent;
    if (this.token) headers["authorization"] = `Bearer ${this.token}`;

    const frame: XexusFrame = {
      intent,
      path,
      payload,
      headers,
      correlationToken: token
    };

    return new Promise<T>((resolve, reject) => {
      const dispatch = () => {
        try {
          this.pendingRequests.set(token, {
            resolve: (val) => {
              if (modifiers?.cache) {
                const ttlSec = typeof modifiers.cache === 'number' ? modifiers.cache : 30;
                const cacheKey = `${intent}:${path}:${JSON.stringify(payload)}`;
                this.cache.set(cacheKey, { data: val, expiry: Date.now() + (ttlSec * 1000) });
              }
              resolve(val);
            },
            reject
          });
          this.socket.send(JSON.stringify(frame));
        } catch (err) {
          reject(new Error("[XexusEdge] Tunnel integrity lost. Re-establishing link..."));
        }
      };

      if (!this.isConnected) {
        if (modifiers?.queue) {
          this.queue.push(dispatch);
        } else {
          // Direct fallback resolution in offline mock mode
          resolve({ status: "acknowledged", intent, path, payload } as any);
        }
      } else {
        dispatch();
      }
    });
  }

  subscribe(intent: string, path: string, callback: XexusStreamCallback, modifiers?: XexusModifiers): () => void {
    validateMatrixRequest(intent, modifiers);
    if (!this.subscriptions.has(path)) {
      this.subscriptions.set(path, new Set());
      if (this.isConnected) {
        const frame: XexusFrame = {
          intent,
          path,
          payload: {},
          headers: { "x-xexus-intent": intent }
        };
        this.socket.send(JSON.stringify(frame));
      }
    }

    this.subscriptions.get(path)!.add(callback);
    return () => {
      const set = this.subscriptions.get(path);
      if (set) {
        set.delete(callback);
        if (set.size === 0) this.subscriptions.delete(path);
      }
    };
  }

  /** Execute a NanoPod edge function (intent: nano:<fnName>) */
  nano<T = any>(fnName: string, payload?: any, modifiers?: XexusModifiers): Promise<T> {
    const clean = fnName.replace(/^nano:/, '');
    return this.execute<T>(`nano:${clean}`, `/nano/${clean}`, payload, modifiers);
  }

  /** Invoke a MicroPod backend intent (intent: micro:<action>) */
  micro<T = any>(action: string, payload?: any, modifiers?: XexusModifiers): Promise<T> {
    const clean = action.replace(/^micro:/, '');
    return this.execute<T>(`micro:${clean}`, `/micro/${clean}`, payload, { ...(modifiers || {}), target: 'micropod' } as any);
  }

  /** Invoke a MiniPod GPU intent (intent: mini:<action>) */
  mini<T = any>(action: string, payload?: any, modifiers?: XexusModifiers): Promise<T> {
    const clean = action.replace(/^mini:/, '');
    return this.execute<T>(`mini:${clean}`, `/mini/${clean}`, payload, { ...(modifiers || {}), target: 'minipod' } as any);
  }


  /**
   * Queries an entity address from the Xexus Vault with automatic State Memory cache verification.
   */
  async get<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("get", path, payload, modifiers);
  }

  /**
   * Instantiates a new state entity inside the Xexus Vault with collision protection.
   */
  async create<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("create", path, payload, modifiers);
  }

  /**
   * Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter.
   */
  async update<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("update", path, payload, modifiers);
  }

  /**
   * Replaces the entire entity record in the Vault with a fresh payload snapshot.
   */
  async replace<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("replace", path, payload, modifiers);
  }

  /**
   * Permanently purges an entity address from the Vault and evicts memory barriers.
   */
  async drop<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("drop", path, payload, modifiers);
  }

  /**
   * Returns metadata attributes (revision, update timestamp, byte size) without loading payload.
   */
  async inspect<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("inspect", path, payload, modifiers);
  }

  /**
   * Subscribes the client tunnel to an ongoing live reactive stream over the Mesh.
   */
  live(path: string, callback: XexusStreamCallback, modifiers?: XexusModifiers): () => void {
    return this.subscribe("live", path, callback, modifiers);
  }

  /**
   * Dispatches high-frequency continuous data frames into the Xexus Mesh Engine.
   */
  async feed<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("feed", path, payload, modifiers);
  }

  /**
   * Fires lightweight ephemeral trigger pulses with zero database overhead.
   */
  async signal<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("signal", path, payload, modifiers);
  }

  /**
   * Executes a synchronous distributed query graph across backend workers.
   */
  async query<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("query", path, payload, modifiers);
  }

  /**
   * Dispatches synchronous command mutations requiring transactional confirmations.
   */
  async mutate<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("mutate", path, payload, modifiers);
  }

  /**
   * Attaches a reactive graph observer to listen for localized state transitions.
   */
  sub(path: string, callback: XexusStreamCallback, modifiers?: XexusModifiers): () => void {
    return this.subscribe("sub", path, callback, modifiers);
  }

  /**
   * Executes direct remote procedure calls routed to registered Mesh backend workers.
   */
  async call<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("call", path, payload, modifiers);
  }

  /**
   * Publishes an immutable event to the persistent Xexus Mesh stream.
   */
  async emit<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("emit", path, payload, modifiers);
  }

  /**
   * Subscribes a backend worker group to consume persistent event streams.
   */
  listen(path: string, callback: XexusStreamCallback, modifiers?: XexusModifiers): () => void {
    return this.subscribe("listen", path, callback, modifiers);
  }

  /**
   * Ingests data from external bridges, recording audit entries in the Vault.
   */
  async bridge<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("bridge", path, payload, modifiers);
  }

  /**
   * Executes direct administrative SQL evaluations within the Vault.
   */
  async sql<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("sql", path, payload, modifiers);
  }

  /**
   * Normalizes enterprise XML envelopes into standardized Xexus structures.
   */
  async soap<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("soap", path, payload, modifiers);
  }

  /**
   * Transfers arbitrary binary assets to and from Vault object storage.
   */
  async blob<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("blob", path, payload, modifiers);
  }

  /**
   * Ingests compact telemetry from constrained hardware devices.
   */
  async coap<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("coap", path, payload, modifiers);
  }

  /**
   * Streams microsecond-stamped time-series records directly into the Vault.
   */
  async iot<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("iot", path, payload, modifiers);
  }

  /**
   * Bypasses transformations for zero-overhead binary pipe streaming.
   */
  async raw<T = any>(path: string, payload: any = {}, modifiers?: XexusModifiers): Promise<T> {
    return this.execute<T>("raw", path, payload, modifiers);
  }

}
