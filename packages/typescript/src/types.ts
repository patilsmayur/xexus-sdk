// ==============================================================================
// XEXUS UNIVERSAL MATRIX TYPES (@xexus/client)
// System: Xexus Universal SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

export interface XexusModifiers {
  safe?: string;         // @safe idempotency token
  sync?: boolean;        // @sync reactive pulse
  defer?: boolean;       // @defer background thread
  projection?: string;   // -> field mask
  limit?: number;        // @paginate limit
  offset?: number;       // @paginate offset
  latest?: boolean;      // @latest client drop
  queue?: boolean;       // @queue client throttle
  retry?: boolean | { maxAttempts?: number; backoffMs?: number };
  cache?: number;        // @cache TTL in seconds
  alert?: string;        // @alert target device token
  alertTitle?: string;   // @alert custom title
  wake?: string;         // @wake target device token
  trx?: boolean;         // @trx atomic outbox transaction
  jitter?: string;       // @jitter client identifier
  migrate?: string;      // @migrate schema version
  twoFa?: boolean;       // @2fa step-up sudo 2FA verification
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
