// ==============================================================================
// XEXUS UNIVERSAL MATRIX TYPES (@xexus/client)
// System: Xexus Universal SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

export interface XexusModifiers {
  safe?: string | boolean;    // @safe idempotency token
  sync?: boolean;             // @sync reactive pulse
  defer?: boolean;            // @defer background thread
  project?: boolean | string; // @project server-side field mask
  projection?: string;        // -> field mask (legacy alias)
  paginate?: boolean;         // @paginate cursor/limit pagination
  limit?: number;             // @paginate limit
  offset?: number;            // @paginate offset
  polybatch?: boolean;        // @polybatch / [+] concurrent sub-intents
  batch?: boolean;            // @batch HyperIngest CopyFrom bulk insert
  tx?: boolean;               // @tx atomic PostgreSQL transaction
  trx?: boolean;              // @trx legacy alias for @tx
  compress?: boolean;         // @compress Zstandard payload compression
  latest?: boolean;           // @latest client drop-tail LIFO
  cache?: number | boolean;   // @cache TTL in seconds
  raw?: boolean;              // @raw binary bypass (incompatible with @project)
  retry?: boolean | { maxAttempts?: number; backoffMs?: number };
  shard?: string | boolean;   // @shard pin to Xexus cell (MUM-01, DEL-01, BLR-01, SGP-01)
  audit?: boolean;            // @audit append immutable record to intent_audit_log
  stream?: boolean;           // @stream chunked micro-frame streaming
  pipe?: boolean;             // @pipe sequential chained intents
  twoFa?: boolean;            // @2fa optional step-up 2FA (mutually exclusive with @mfa)
  mfa?: boolean;              // @mfa strict mandatory MFA (mutually exclusive with @2fa)
  rls?: boolean;              // @rls PostgreSQL Row-Level Security claim injection
  mtls?: boolean;             // @mtls TLS listener strict mTLS enforcement
  queue?: boolean;            // @queue client leaky-bucket FIFO throttle
  commit?: boolean;           // @commit offline journal replay marker
  ttl?: number;               // @ttl override cache TTL (1..86400s)
  priority?: boolean;         // @priority high-priority execution lane
  xemail?: boolean;           // @xemail trigger enabled xemail automation
  alert?: string;             // @alert target device token
  alertTitle?: string;        // @alert custom title
  wake?: string;              // @wake target device token
  jitter?: string;            // @jitter client identifier
  migrate?: string;           // @migrate schema version
  [key: string]: any;
}

export interface XexusFrame {
  intent: string;
  path: string;
  payload: any;
  headers: Record<string, string>;
  correlationToken?: string;
  replyChannel?: string;
}

export interface XexusMeshPulse {
  channel: string;
  payload: any;
  timestamp: number;
}

export type XexusStreamCallback = (payload: any) => void;
export type XexusWorkerHandler = (payload: any, frame: XexusFrame) => Promise<any> | any;

export interface UploadOptions {
  onProgress?: (percentage: number, bytesSent: number, totalBytes: number) => void;
  metadata?: Record<string, string>;
  publicRead?: boolean;
}

export interface StorageReceipt {
  status: string;
  path: string;
  url: string;
  sizeBytes: number;
  mimeType: string;
  provider: string;
  isDirect: boolean;
  committedAt: string;
  sha256?: string;
  metadata?: Record<string, string>;
}

export interface StorageCapabilities {
  provider: string;
  direct_upload_supported: boolean;
  direct_upload_enabled?: boolean;
  max_inband_bytes: number;
  max_direct_bytes: number;
  multipart_supported?: boolean;
  multipart_threshold?: number;
  multipart_chunk_size?: number;
  bucket_name?: string;
  region?: string;
}
