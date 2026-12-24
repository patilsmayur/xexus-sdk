// ==============================================================================
// XEXUS UNIVERSAL MATRIX TYPES (lib/src/xexus_types.dart)
// System: Xexus Universal Flutter SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'dart:async';

/// Callback invoked when a real-time event is received over the edge stream.
typedef XexusStreamCallback = void Function(dynamic payload);

/// Callback for tracking file upload progress.
typedef XexusProgressCallback = void Function(
    double percentage, int bytesSent, int totalBytes);

/// Standard 17 Modifiers configuration for Matrix requests.
class XexusModifiers {
  /// @safe - Distributed idempotency token
  final String? safe;

  /// @sync - Reactive mesh invalidation pulse
  final bool? sync;

  /// @defer - Asynchronous background execution
  final bool? defer;

  /// @projection - Field mask / projection selector (e.g. "id,name,tier")
  final String? projection;

  /// @limit - Page size limit for queries (1 to 10000)
  final int? limit;

  /// @offset - Page offset for pagination
  final int? offset;

  /// @latest - Drop-tail LIFO client execution (skip stale in-flight responses)
  final bool? latest;

  /// @queue - Lossless FIFO offline request queuing
  final bool? queue;

  /// @retry - Automatic exponential backoff retry policy
  final bool? retry;

  /// Retry policy options
  final int? maxRetries;
  final int? backoffMs;

  /// @cache - Client-side in-memory cache TTL in seconds
  final int? cache;

  /// @alert - Visible banner push notification target token
  final String? alert;
  final String? alertTitle;

  /// @wake - Silent background wake-up notification target token
  final String? wake;

  /// @trx - Atomic dual-write outbox transaction
  final bool? trx;

  /// @jitter - Rate-limiting client identifier
  final String? jitter;

  /// @migrate - In-RAM JSON schema version
  final String? migrate;

  /// @2fa - Step-up sudo 2FA verification (Passkey/TOTP)
  final bool? twoFa;

  /// Custom modifier flags or parameters
  final Map<String, dynamic>? custom;

  const XexusModifiers({
    this.safe,
    this.sync,
    this.defer,
    this.projection,
    this.limit,
    this.offset,
    this.latest,
    this.queue,
    this.retry,
    this.maxRetries,
    this.backoffMs,
    this.cache,
    this.alert,
    this.alertTitle,
    this.wake,
    this.trx,
    this.jitter,
    this.migrate,
    this.twoFa,
    this.custom,
  });

  /// Serializes modifiers to a JSON-compatible map.
  Map<String, dynamic> toJson() {
    final map = <String, dynamic>{};
    if (safe != null) map['@safe'] = safe;
    if (sync == true) map['@sync'] = true;
    if (defer == true) map['@defer'] = true;
    if (projection != null) map['@projection'] = projection;
    if (limit != null) map['@limit'] = limit;
    if (offset != null) map['@offset'] = offset;
    if (latest == true) map['@latest'] = true;
    if (queue == true) map['@queue'] = true;
    if (retry == true) {
      if (maxRetries != null || backoffMs != null) {
        map['@retry'] = {
          'maxRetries': maxRetries ?? 3,
          'backoffMs': backoffMs ?? 500,
        };
      } else {
        map['@retry'] = true;
      }
    }
    if (cache != null) map['@cache'] = cache;
    if (alert != null) map['@alert'] = alert;
    if (alertTitle != null) map['@alertTitle'] = alertTitle;
    if (wake != null) map['@wake'] = wake;
    if (trx == true) map['@trx'] = true;
    if (jitter != null) map['@jitter'] = jitter;
    if (migrate != null) map['@migrate'] = migrate;
    if (twoFa == true) map['@2fa'] = true;

    if (custom != null) {
      custom!.forEach((key, value) {
        final k = key.startsWith('@') ? key : '@$key';
        map[k] = value;
      });
    }

    return map;
  }
}

/// Bidirectional multiplexed frame on the persistent WebSocket pipe.
class XexusFrame {
  final String id;
  final String correlationToken;
  final String intent;
  final String path;
  final dynamic payload;
  final Map<String, dynamic> modifiers;
  final String? virtualUser;
  final int? statusCode;
  final double? durationMs;
  final String? status;
  final String? error;

  XexusFrame({
    required this.id,
    required this.correlationToken,
    required this.intent,
    required this.path,
    this.payload,
    this.modifiers = const {},
    this.virtualUser,
    this.statusCode,
    this.durationMs,
    this.status,
    this.error,
  });

  factory XexusFrame.fromJson(Map<String, dynamic> json) {
    return XexusFrame(
      id: json['id']?.toString() ?? '',
      correlationToken: json['correlationToken']?.toString() ??
          json['id']?.toString() ??
          '',
      intent: json['intent']?.toString() ?? '',
      path: json['path']?.toString() ?? '',
      payload: json['payload'] ?? json['result'],
      modifiers: json['modifiers'] is Map
          ? Map<String, dynamic>.from(json['modifiers'] as Map)
          : {},
      virtualUser: json['virtual_user']?.toString(),
      statusCode: json['statusCode'] is int ? json['statusCode'] as int : null,
      durationMs: json['durationMs'] is num
          ? (json['durationMs'] as num).toDouble()
          : null,
      status: json['status']?.toString(),
      error: json['error']?.toString(),
    );
  }

  Map<String, dynamic> toJson() {
    final map = <String, dynamic>{
      'id': id,
      'correlationToken': correlationToken,
      'intent': intent,
      'path': path,
      'payload': payload ?? {},
      'modifiers': modifiers,
    };
    if (virtualUser != null) map['virtual_user'] = virtualUser;
    if (statusCode != null) map['statusCode'] = statusCode;
    if (durationMs != null) map['durationMs'] = durationMs;
    if (status != null) map['status'] = status;
    if (error != null) map['error'] = error;
    return map;
  }
}

/// Standardized result receipt returned by all Edge execution operations.
class XexusReceipt<T> {
  final T result;
  final double wireDurationMs;
  final double? serverDurationMs;
  final int statusCode;
  final String intent;
  final String path;

  XexusReceipt({
    required this.result,
    required this.wireDurationMs,
    this.serverDurationMs,
    required this.statusCode,
    required this.intent,
    required this.path,
  });

  @override
  String toString() {
    return 'XexusReceipt($intent:$path, statusCode: $statusCode, wireRTT: ${wireDurationMs.toStringAsFixed(2)}ms)';
  }
}

/// Active subscription handle for real-time streams.
class XexusStreamSubscription {
  final String path;
  final XexusStreamCallback callback;
  final void Function() _onCancel;
  bool _isCanceled = false;

  XexusStreamSubscription({
    required this.path,
    required this.callback,
    required void Function() onCancel,
  }) : _onCancel = onCancel;

  bool get isCanceled => _isCanceled;

  void cancel() {
    if (!_isCanceled) {
      _isCanceled = true;
      _onCancel();
    }
  }
}

/// Exception thrown when validation fails or edge streaming returns an error.
class XexusException implements Exception {
  final String message;
  final String? code;
  final int? statusCode;
  final dynamic details;

  XexusException(this.message, {this.code, this.statusCode, this.details});

  @override
  String toString() {
    if (code != null) return 'XexusException [$code]: $message';
    return 'XexusException: $message';
  }
}

/// Storage upload options.
class XexusUploadOptions {
  final XexusProgressCallback? onProgress;
  final Map<String, String>? metadata;
  final bool publicRead;

  const XexusUploadOptions({
    this.onProgress,
    this.metadata,
    this.publicRead = false,
  });
}

/// Signed upload ticket returned by the storage subsystem.
class XexusStorageTicket {
  final String uploadId;
  final String uploadUrl;
  final String downloadUrl;
  final String blobKey;
  final int maxBytes;
  final DateTime expiresAt;

  XexusStorageTicket({
    required this.uploadId,
    required this.uploadUrl,
    required this.downloadUrl,
    required this.blobKey,
    required this.maxBytes,
    required this.expiresAt,
  });

  factory XexusStorageTicket.fromJson(Map<String, dynamic> json) {
    return XexusStorageTicket(
      uploadId: json['upload_id']?.toString() ?? '',
      uploadUrl: json['upload_url']?.toString() ?? '',
      downloadUrl: json['download_url']?.toString() ?? '',
      blobKey: json['blob_key']?.toString() ?? '',
      maxBytes: json['max_bytes'] is int ? json['max_bytes'] as int : 10485760,
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString()) ??
              DateTime.now().add(const Duration(minutes: 15))
          : DateTime.now().add(const Duration(minutes: 15)),
    );
  }
}
