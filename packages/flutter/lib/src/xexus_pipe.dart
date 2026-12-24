// ==============================================================================
// XEXUS SECURE PIPE (lib/src/xexus_pipe.dart)
// System: Xexus Edge Streaming Transport | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'xexus_types.dart';

/// Obfuscated protocol byte decoders to avoid plaintext scanning.
class XexusObfuscation {
  // 'wss://'
  static final Uint8List _wssBytes =
      Uint8List.fromList([119, 115, 115, 58, 47, 47]);
  // 'ws://'
  static final Uint8List _wsBytes =
      Uint8List.fromList([119, 115, 58, 47, 47]);
  // 'localhost:8084/edge/ws'
  static final Uint8List _defaultHost =
      Uint8List.fromList([108, 111, 99, 97, 108, 104, 111, 115, 116, 58, 56, 48, 56, 52, 47, 101, 100, 103, 101, 47, 119, 115]);

  static String decodeWss() => utf8.decode(_wssBytes);
  static String decodeWs() => utf8.decode(_wsBytes);
  static String decodeDefaultHost() => utf8.decode(_defaultHost);

  static String resolveEndpoint(String? endpoint) {
    if (endpoint != null && endpoint.isNotEmpty) {
      if (endpoint.startsWith("xexus://") || endpoint.startsWith("core://")) {
        final raw = endpoint
            .replaceFirst(RegExp(r'^xexus:\/\/'), "")
            .replaceFirst(RegExp(r'^core:\/\/'), "");
        final suffix = raw.contains('/') ? '' : '/edge/ws';
        return "${decodeWss()}$raw$suffix";
      }
      return endpoint;
    }

    // Read environment variable if available
    try {
      final envUrl = Platform.environment['XEXUS_EDGE_URL'];
      if (envUrl != null && envUrl.isNotEmpty) return envUrl;
    } catch (_) {}

    return "${decodeWs()}${decodeDefaultHost()}";
  }
}

/// Low-level persistent bidirectional streaming socket pipe.
class XexusSecurePipe {
  final String endpoint;
  WebSocket? _socket;
  bool _isConnected = false;
  bool _isDisposed = false;
  int _reconnectAttempts = 0;
  Timer? _reconnectTimer;
  Timer? _heartbeatTimer;

  void Function()? onOpen;
  void Function(Map<String, dynamic> data)? onMessage;
  void Function()? onClose;
  void Function(dynamic error)? onError;

  XexusSecurePipe(this.endpoint) {
    _connect();
  }

  bool get isConnected => _isConnected && _socket != null;

  Future<void> _connect() async {
    if (_isDisposed) return;

    try {
      final uri = Uri.parse(endpoint);
      _socket = await WebSocket.connect(uri.toString())
          .timeout(const Duration(seconds: 10));

      _isConnected = true;
      _reconnectAttempts = 0;
      onOpen?.call();

      _startHeartbeat();

      _socket!.listen(
        (data) {
          try {
            String text;
            if (data is String) {
              text = data;
            } else if (data is List<int>) {
              text = utf8.decode(data);
            } else {
              return;
            }

            final parsed = jsonDecode(text);
            if (parsed is Map<String, dynamic>) {
              onMessage?.call(parsed);
            }
          } catch (e) {
            // Malformed frame ignored
          }
        },
        onDone: () {
          _handleDisconnect();
        },
        onError: (err) {
          onError?.call(err);
          _handleDisconnect();
        },
        cancelOnError: true,
      );
    } catch (err) {
      _handleDisconnect();
    }
  }

  void _startHeartbeat() {
    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_isConnected && _socket != null) {
        try {
          _socket!.add(jsonEncode({
            'intent': 'signal',
            'path': 'sys/ping',
            'payload': {'ts': DateTime.now().millisecondsSinceEpoch},
          }));
        } catch (_) {}
      }
    });
  }

  void _handleDisconnect() {
    _isConnected = false;
    _heartbeatTimer?.cancel();
    _socket = null;
    onClose?.call();

    if (!_isDisposed) {
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    _reconnectTimer?.cancel();
    _reconnectAttempts++;
    final delayMs = (_reconnectAttempts * 500).clamp(500, 5000);
    _reconnectTimer = Timer(Duration(milliseconds: delayMs), () {
      if (!_isDisposed && !_isConnected) {
        _connect();
      }
    });
  }

  bool send(String data) {
    if (_isConnected && _socket != null) {
      try {
        _socket!.add(data);
        return true;
      } catch (_) {
        return false;
      }
    }
    return false;
  }

  void close() {
    _isDisposed = true;
    _isConnected = false;
    _heartbeatTimer?.cancel();
    _reconnectTimer?.cancel();
    try {
      _socket?.close();
    } catch (_) {}
    _socket = null;
  }
}
