// ==============================================================================
// XEXUS STORAGE CLIENT (packages/typescript/src/storage/XexusStorageClient.ts)
// System: Xexus Storage Engine | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import { StorageCapabilities, StorageReceipt, UploadOptions } from '../types';

export class XexusStorageError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(message: string, code: string = 'STORAGE_ERROR', status: number = 400) {
    super(`[Xexus Storage] ${message}`);
    this.name = 'XexusStorageError';
    this.code = code;
    this.status = status;
  }
}

export class XexusStorageClient {
  constructor(private client: any) {}

  async getCapabilities(): Promise<StorageCapabilities> {
    try {
      if (typeof fetch !== 'undefined') {
        const res = await fetch('http://localhost:8080/capabilities');
        if (res.ok) {
          const data: any = await res.json();
          if (data && data.storage) return data.storage;
        }
      }
      const res = await this.client.call('storage/capabilities', {});
      if (res && typeof res.max_inband_bytes === 'number') {
        return res;
      }
      if (res && res.storage && typeof res.storage.max_inband_bytes === 'number') {
        return res.storage;
      }
    } catch {
      // offline fallback
    }
    return {
      provider: 'local_vault',
      direct_upload_supported: false,
      direct_upload_enabled: false,
      max_inband_bytes: 10485760,
      max_direct_bytes: 10485760,
      multipart_supported: false
    };
  }

  async getReadUrl(path: string): Promise<string> {
    const res = await this.client.call('storage/read_ticket', { path });
    return res.url || res;
  }

  async upload(path: string, file: any, options?: UploadOptions): Promise<StorageReceipt> {
    const size = typeof file?.size === 'number' ? file.size : (typeof file?.byteLength === 'number' ? file.byteLength : (file?.length || 0));
    const mimeType = file?.type || options?.metadata?.mime_type || 'application/octet-stream';

    // Step 1: Pre-upload client check for local vault limit (10MB)
    const caps = await this.getCapabilities();
    const maxInband = (typeof caps?.max_inband_bytes === 'number') ? caps.max_inband_bytes : 10485760;
    const isDirect = Boolean(caps?.direct_upload_supported);
    if (!isDirect && size > maxInband) {
      throw new XexusStorageError(
        `PAYLOAD_TOO_LARGE: File size (${size} bytes) exceeds the 10MB in-band memory limit for local vault storage. Configure an external StoragePlugin for large file support.`,
        'PAYLOAD_TOO_LARGE',
        413
      );
    }

    // Step 2: Acquire authorized upload ticket
    const ticket = await this.client.call('storage/request_upload', {
      path,
      file_size_bytes: size,
      mime_type: mimeType,
      metadata: options?.metadata,
      public_read: options?.publicRead
    });

    if (!ticket || !ticket.upload_url) {
      throw new XexusStorageError('Failed to acquire storage upload ticket', 'TICKET_ACQUISITION_FAILED', 500);
    }

    // Step 3: Direct upload to storage endpoint
    if (!ticket.is_multipart) {
      await this.uploadBuffer(ticket.upload_url, ticket.upload_method || 'PUT', ticket.headers || {}, file, options?.onProgress);
    } else {
      const partSize = ticket.part_size || (25 * 1024 * 1024);
      const urls = ticket.multipart_urls || [ticket.upload_url];
      let bytesUploaded = 0;

      for (let i = 0; i < urls.length; i++) {
        const start = i * partSize;
        const end = Math.min(start + partSize, size);
        const chunk = file.slice ? file.slice(start, end) : (file.subarray ? file.subarray(start, end) : file);
        await this.uploadBuffer(urls[i], 'PUT', { 'Content-Type': mimeType }, chunk);
        bytesUploaded += (end - start);
        if (options?.onProgress) {
          options.onProgress(Math.round((bytesUploaded / size) * 100), bytesUploaded, size);
        }
      }
    }

    // Step 4: Finalize upload with Xexus Core
    const receipt: StorageReceipt = await this.client.call('storage/finalize_upload', {
      path,
      upload_id: ticket.upload_id || 'single_put',
      size,
      mime_type: mimeType
    });

    return receipt;
  }

  private async uploadBuffer(url: string, method: string, headers: Record<string, string>, data: any, onProgress?: any): Promise<void> {
    if (typeof fetch !== 'undefined') {
      const res = await fetch(url, {
        method,
        headers,
        body: data
      });
      if (!res.ok) {
        throw new XexusStorageError(`Direct upload failed with status ${res.status}: ${res.statusText}`, 'UPLOAD_FAILED', res.status);
      }
      if (onProgress) {
        const size = typeof data?.size === 'number' ? data.size : (data?.length || 0);
        onProgress(100, size, size);
      }
      return;
    }

    // Node.js fallback
    const isHttps = url.startsWith('https:');
    const httpLib = isHttps ? require('https') : require('http');
    const parsed = new URL(url);

    await new Promise((resolve, reject) => {
      const req = httpLib.request(parsed, {
        method,
        headers
      }, (res: any) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(true);
        } else {
          reject(new XexusStorageError(`Direct upload failed with status ${res.statusCode}`, 'UPLOAD_FAILED', res.statusCode));
        }
      });
      req.on('error', reject);
      if (data && typeof data.pipe === 'function') {
        data.pipe(req);
      } else {
        req.end(data);
      }
    });
  }
}