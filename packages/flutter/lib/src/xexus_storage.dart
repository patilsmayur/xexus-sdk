// ==============================================================================
// XEXUS STORAGE SUBSYSTEM (lib/src/xexus_storage.dart)
// System: Xexus Pluggable Storage (Direct-to-Bucket / Vault) | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
import 'xexus_types.dart';
import 'xexus_edge.dart';

/// Storage subsystem client for direct-to-bucket and vault blob management.
class XexusStorageClient {
  final XexusEdge _edge;

  XexusStorageClient(this._edge);

  /// Computes the SHA-256 hex digest of a byte sequence.
  String computeSha256(List<int> bytes) {
    return sha256.convert(bytes).toString();
  }

  /// Queries the storage engine capabilities from the Edge gateway.
  Future<Map<String, dynamic>> getCapabilities() async {
    final receipt = await _edge.execute(
      intent: 'inspect',
      path: 'storage/capabilities',
    );
    if (receipt.result is Map<String, dynamic>) {
      return receipt.result as Map<String, dynamic>;
    }
    return {'provider': 'vault', 'direct_upload_supported': false};
  }

  /// Requests a pre-signed Direct-to-Bucket upload ticket.
  Future<XexusStorageTicket> requestUpload({
    required String filename,
    required int fileSizeBytes,
    String mimeType = 'application/octet-stream',
    String? sha256Hash,
    XexusUploadOptions? options,
  }) async {
    final receipt = await _edge.execute(
      intent: 'call',
      path: 'storage/upload/request',
      payload: {
        'filename': filename,
        'file_size': fileSizeBytes,
        'mime_type': mimeType,
        'sha256': sha256Hash ?? '',
        'metadata': options?.metadata ?? {},
        'public_read': options?.publicRead ?? false,
      },
    );

    if (receipt.result is Map<String, dynamic>) {
      return XexusStorageTicket.fromJson(receipt.result as Map<String, dynamic>);
    }
    throw XexusException('Failed to obtain storage upload ticket',
        details: receipt.result);
  }

  /// Finalizes an upload after bytes have been transferred.
  Future<Map<String, dynamic>> finalizeUpload({
    required String uploadId,
    String? sha256Hash,
  }) async {
    final receipt = await _edge.execute(
      intent: 'call',
      path: 'storage/upload/finalize',
      payload: {
        'upload_id': uploadId,
        'sha256': sha256Hash ?? '',
      },
    );

    if (receipt.result is Map<String, dynamic>) {
      return receipt.result as Map<String, dynamic>;
    }
    return {'status': 'completed', 'upload_id': uploadId};
  }

  /// Requests a secure read ticket with a pre-signed download URL.
  Future<String> getReadTicket(String blobKey) async {
    final receipt = await _edge.execute(
      intent: 'get',
      path: 'storage/read/ticket',
      payload: {'blob_key': blobKey},
    );

    if (receipt.result is Map && receipt.result['download_url'] != null) {
      return receipt.result['download_url'].toString();
    }
    return blobKey;
  }

  /// Uploads raw bytes to the Xexus Vault or Direct Bucket.
  Future<Map<String, dynamic>> uploadBytes({
    required String filename,
    required List<int> bytes,
    String mimeType = 'application/octet-stream',
    XexusUploadOptions? options,
  }) async {
    final hash = computeSha256(bytes);

    // 1. Request upload ticket from gateway
    final ticket = await requestUpload(
      filename: filename,
      fileSizeBytes: bytes.length,
      mimeType: mimeType,
      sha256Hash: hash,
      options: options,
    );

    // 2. Perform direct byte upload via HTTP PUT or fallback in-band stream
    if (ticket.uploadUrl.isNotEmpty && ticket.uploadUrl.startsWith('http')) {
      final client = HttpClient();
      try {
        final uri = Uri.parse(ticket.uploadUrl);
        final req = await client.putUrl(uri);
        req.headers.contentType = ContentType.parse(mimeType);
        req.headers.contentLength = bytes.length;

        // Stream bytes with progress reporting
        int sent = 0;
        const chunkSize = 64 * 1024;
        for (int i = 0; i < bytes.length; i += chunkSize) {
          final end = (i + chunkSize < bytes.length) ? i + chunkSize : bytes.length;
          final chunk = bytes.sublist(i, end);
          req.add(chunk);
          sent += chunk.length;
          options?.onProgress?.call(sent / bytes.length, sent, bytes.length);
        }

        final resp = await req.close();
        if (resp.statusCode >= 400) {
          throw XexusException('Direct storage upload failed with HTTP ${resp.statusCode}');
        }
      } finally {
        client.close();
      }
    } else {
      // Fallback: In-band Base64 payload storage
      final b64 = base64Encode(bytes);
      await _edge.execute(
        intent: 'create',
        path: 'vault/blob/store',
        payload: {
          'filename': filename,
          'mime_type': mimeType,
          'file_size': bytes.length,
          'sha256': hash,
          'data_base64': b64,
        },
      );
      options?.onProgress?.call(1.0, bytes.length, bytes.length);
    }

    // 3. Finalize upload
    return await finalizeUpload(
      uploadId: ticket.uploadId,
      sha256Hash: hash,
    );
  }
}
