// ==============================================================================
// XEXUS EDGE CONSUMER (lib/src/xexus_edge.dart)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'xexus_types.dart';
import 'xexus_pipe.dart';
import 'xexus_validation.dart';
import 'xexus_storage.dart';

class _CacheEntry {
  final dynamic data;
  final DateTime expiresAt;
  _CacheEntry(this.data, this.expiresAt);
  bool get isExpired => DateTime.now().isAfter(expiresAt);
}

/// The official Xexus Edge Consumer Client for Flutter & Dart.
/// Communicates directly with the Xexus Edge persistent streaming tunnel.
class XexusEdge {
  final String endpoint;
  final String? token;
  late final XexusStorageClient storage;

  XexusSecurePipe? _pipe;
  final _connectionStateController = StreamController<bool>.broadcast();
  bool _isConnected = false;

  final Map<String, Completer<XexusFrame>> _pending = {};
  final Map<String, Set<XexusStreamCallback>> _subscriptions = {};
  final Map<String, _CacheEntry> _cache = {};
  final Map<String, String> _latestActiveToken = {};
  final List<void Function()> _offlineQueue = [];

  XexusEdge({String? endpoint, String? token})
      : endpoint = XexusObfuscation.resolveEndpoint(endpoint),
        token = token {
    storage = XexusStorageClient(this);
    _initPipe();
  }

  /// True if the persistent streaming tunnel is open and ready.
  bool get isConnected => _isConnected;

  /// Stream of connection state changes (useful for Flutter StreamBuilders).
  Stream<bool> get onConnectionChanged => _connectionStateController.stream;

  void _initPipe() {
    _pipe = XexusSecurePipe(endpoint);

    _pipe!.onOpen = () {
      _isConnected = true;
      _connectionStateController.add(true);
      _flushOfflineQueue();
    };

    _pipe!.onClose = () {
      _isConnected = false;
      _connectionStateController.add(false);
    };

    _pipe!.onError = (err) {
      // Reconnection handled automatically by XexusSecurePipe
    };

    _pipe!.onMessage = (frameMap) {
      final frame = XexusFrame.fromJson(frameMap);

      // 1. Resolve pending request if correlationToken matches
      if (frame.correlationToken.isNotEmpty &&
          _pending.containsKey(frame.correlationToken)) {
        final completer = _pending.remove(frame.correlationToken)!;
        if (frame.error != null && frame.error!.isNotEmpty) {
          completer.completeError(
            XexusException(
              frame.error!,
              statusCode: frame.statusCode ?? 500,
              details: frame.payload,
            ),
          );
        } else {
          completer.complete(frame);
        }
        return;
      }

      // 2. Dispatch to real-time subscribers if path matches
      final subscribers = _subscriptions[frame.path];
      if (subscribers != null && subscribers.isNotEmpty) {
        for (final cb in List.from(subscribers)) {
          try {
            cb(frame.payload);
          } catch (_) {}
        }
      }
    };
  }

  void _flushOfflineQueue() {
    if (_offlineQueue.isEmpty) return;
    final queueCopy = List<void Function()>.from(_offlineQueue);
    _offlineQueue.clear();
    for (final task in queueCopy) {
      task();
    }
  }

  /// Executes any matrix intent across the persistent edge stream.
  Future<XexusReceipt<T>> execute<T>({
    required String intent,
    required String path,
    dynamic payload,
    XexusModifiers? modifiers,
    String? virtualUser,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    // 1. Enforce Matrix SSoT Rules & Boundaries
    XexusValidation.validateRequest(
      intent: intent,
      path: path,
      payload: payload,
      modifiers: modifiers,
    );

    // 2. Client-Side @cache Layer (Zero Network RTT on hits)
    final cacheKey = '$intent:$path:${jsonEncode(payload ?? {})}';
    if (modifiers?.cache != null && modifiers!.cache! > 0) {
      final cached = _cache[cacheKey];
      if (cached != null && !cached.isExpired) {
        return XexusReceipt<T>(
          result: cached.data as T,
          wireDurationMs: 0.05,
          serverDurationMs: 0.0,
          statusCode: 200,
          intent: intent,
          path: path,
        );
      }
    }

    // 3. Client-Side @latest Drop-Tail LIFO Handling
    final correlationToken = 'req_${DateTime.now().microsecondsSinceEpoch}_${Random().nextInt(9999)}';
    if (modifiers?.latest == true) {
      final oldToken = _latestActiveToken[path];
      if (oldToken != null && _pending.containsKey(oldToken)) {
        final stale = _pending.remove(oldToken);
        stale?.completeError(
          XexusException(
            'Request dropped by @latest modifier (superseded by newer request)',
            code: 'REQUEST_DROPPED_BY_LATEST',
          ),
        );
      }
      _latestActiveToken[path] = correlationToken;
    }

    // 4. Execution with optional @retry logic
    final maxAttempts = (modifiers?.retry == true) ? (modifiers?.maxRetries ?? 3) : 1;
    final backoffMs = modifiers?.backoffMs ?? 500;

    int attempt = 0;
    while (attempt < maxAttempts) {
      attempt++;
      try {
        final receipt = await _sendFrame<T>(
          correlationToken: correlationToken,
          intent: intent,
          path: path,
          payload: payload,
          modifiers: modifiers,
          virtualUser: virtualUser,
          timeout: timeout,
        );

        // Populate @cache on success
        if (modifiers?.cache != null && modifiers!.cache! > 0) {
          _cache[cacheKey] = _CacheEntry(
            receipt.result,
            DateTime.now().add(Duration(seconds: modifiers.cache!)),
          );
        }

        return receipt;
      } catch (err) {
        if (attempt >= maxAttempts) rethrow;
        await Future.delayed(Duration(milliseconds: backoffMs * attempt));
      }
    }

    throw XexusException('Execution failed after $maxAttempts attempts.');
  }

  Future<XexusReceipt<T>> _sendFrame<T>({
    required String correlationToken,
    required String intent,
    required String path,
    dynamic payload,
    XexusModifiers? modifiers,
    String? virtualUser,
    required Duration timeout,
  }) async {
    final completer = Completer<XexusFrame>();
    _pending[correlationToken] = completer;

    final frame = XexusFrame(
      id: correlationToken,
      correlationToken: correlationToken,
      intent: intent,
      path: path,
      payload: payload,
      modifiers: modifiers?.toJson() ?? {},
      virtualUser: virtualUser,
    );

    final rawJson = jsonEncode(frame.toJson());
    final t0 = DateTime.now().microsecondsSinceEpoch;

    void transmit() {
      final ok = _pipe?.send(rawJson) ?? false;
      if (!ok) {
        // If @queue modifier is active, hold in offline FIFO queue
        if (modifiers?.queue == true) {
          _offlineQueue.add(transmit);
          return;
        }
        _pending.remove(correlationToken);
        completer.completeError(
          XexusException('Xexus Edge Stream offline: socket not ready.'),
        );
      }
    }

    transmit();

    final responseFrame = await completer.future.timeout(
      timeout,
      onTimeout: () {
        _pending.remove(correlationToken);
        throw XexusException(
          'Timeout waiting for stream response ($intent:$path) after ${timeout.inSeconds}s',
          code: 'TIMEOUT',
        );
      },
    );

    final t1 = DateTime.now().microsecondsSinceEpoch;
    final wireDurationMs = (t1 - t0) / 1000.0;

    dynamic parsedResult = responseFrame.payload;
    if (parsedResult is Map && parsedResult['result'] != null) {
      parsedResult = parsedResult['result'];
    }

    return XexusReceipt<T>(
      result: parsedResult as T,
      wireDurationMs: wireDurationMs,
      serverDurationMs: responseFrame.durationMs,
      statusCode: responseFrame.statusCode ?? 200,
      intent: intent,
      path: path,
    );
  }

  // ============================================================================
  // GROUP 1: CORE CRUD INTENTS (Route to Persistent Vault)
  // ============================================================================

  /// [get] Read persistent entity from Vault / Cache.
  Future<XexusReceipt<T>> get<T>(String path, {XexusModifiers? modifiers}) {
    return execute<T>(intent: 'get', path: path, modifiers: modifiers);
  }

  /// [create] Commit brand new entity into Persistent Vault.
  Future<XexusReceipt<T>> create<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'create', path: path, payload: payload, modifiers: modifiers);
  }

  /// [update] Partially update existing entity in Persistent Vault.
  Future<XexusReceipt<T>> update<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'update', path: path, payload: payload, modifiers: modifiers);
  }

  /// [replace] Completely overwrite entity in Persistent Vault.
  Future<XexusReceipt<T>> replace<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'replace', path: path, payload: payload, modifiers: modifiers);
  }

  /// [drop] Permanently evict entity from Persistent Vault.
  Future<XexusReceipt<T>> drop<T>(String path, {XexusModifiers? modifiers}) {
    return execute<T>(intent: 'drop', path: path, modifiers: modifiers);
  }

  /// [inspect] Inspect schema, metadata, and version attributes of entity.
  Future<XexusReceipt<T>> inspect<T>(String path, {XexusModifiers? modifiers}) {
    return execute<T>(intent: 'inspect', path: path, modifiers: modifiers);
  }

  // ============================================================================
  // GROUP 2: REAL-TIME INTENTS (Route to Mesh Engine)
  // ============================================================================

  /// [live] Subscribe to high-frequency live data stream.
  XexusStreamSubscription live(String path, XexusStreamCallback onData) {
    _subscriptions.putIfAbsent(path, () => {}).add(onData);
    _pipe?.send(jsonEncode({
      'intent': 'live',
      'path': path,
      'modifiers': {'@sub': true},
    }));

    return XexusStreamSubscription(
      path: path,
      callback: onData,
      onCancel: () {
        _subscriptions[path]?.remove(onData);
      },
    );
  }

  /// [feed] Subscribe to persistent ordered event feed stream.
  XexusStreamSubscription feed(String path, XexusStreamCallback onData) {
    _subscriptions.putIfAbsent(path, () => {}).add(onData);
    _pipe?.send(jsonEncode({
      'intent': 'feed',
      'path': path,
      'modifiers': {'@sub': true},
    }));

    return XexusStreamSubscription(
      path: path,
      callback: onData,
      onCancel: () {
        _subscriptions[path]?.remove(onData);
      },
    );
  }

  /// [signal] Send lightweight ephemeral control signal.
  Future<XexusReceipt<T>> signal<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'signal', path: path, payload: payload, modifiers: modifiers);
  }

  // ============================================================================
  // GROUP 3: RPC / GRAPH INTENTS (Mesh Request / Reply)
  // ============================================================================

  /// [call] Request remote execution on registered Mesh Worker.
  Future<XexusReceipt<T>> call<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'call', path: path, payload: payload, modifiers: modifiers);
  }

  /// [query] Query graph or composite entities across the Mesh.
  Future<XexusReceipt<T>> query<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'query', path: path, payload: payload, modifiers: modifiers);
  }

  /// [mutate] Execute graph or multi-resource atomic mutation.
  Future<XexusReceipt<T>> mutate<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'mutate', path: path, payload: payload, modifiers: modifiers);
  }

  /// [sub] Subscribe to graph-level reactive changes.
  XexusStreamSubscription sub(String path, XexusStreamCallback onData) {
    return live(path, onData);
  }

  // ============================================================================
  // GROUP 4: BUS & INGRESS INTENTS (Mesh Stream Fabric)
  // ============================================================================

  /// [emit] Publish message to event bus channel.
  Future<XexusReceipt<T>> emit<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'emit', path: path, payload: payload, modifiers: modifiers);
  }

  /// [listen] Subscribe to event bus channel.
  XexusStreamSubscription listen(String path, XexusStreamCallback onData) {
    return live(path, onData);
  }

  /// [bridge] Interconnect edge stream to foreign protocol bridge.
  Future<XexusReceipt<T>> bridge<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'bridge', path: path, payload: payload, modifiers: modifiers);
  }

  /// [hook] Dispatch webhook notification to external endpoint.
  Future<XexusReceipt<T>> hook<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'hook', path: path, payload: payload, modifiers: modifiers);
  }

  // ============================================================================
  // GROUP 5: SPECIALIZED & LEGACY INTENTS
  // ============================================================================

  /// [sql] Execute parameterized SQL directly against Persistent Vault fabric.
  Future<XexusReceipt<T>> sql<T>(String sqlQuery, {XexusModifiers? modifiers}) {
    return execute<T>(
      intent: 'sql',
      path: 'vault/raw_sql_execution',
      payload: {'query': sqlQuery},
      modifiers: modifiers,
    );
  }

  /// [blob] Access binary asset from vault.
  Future<XexusReceipt<T>> blob<T>(String path, {XexusModifiers? modifiers}) {
    return execute<T>(intent: 'blob', path: path, modifiers: modifiers);
  }

  /// [soap] Forward legacy XML/SOAP payload through translator envelope.
  Future<XexusReceipt<T>> soap<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'soap', path: path, payload: payload, modifiers: modifiers);
  }

  /// [raw] Transmit unformatted raw payload.
  Future<XexusReceipt<T>> raw<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'raw', path: path, payload: payload, modifiers: modifiers);
  }

  /// [coap] Ingest compact telemetry from constrained hardware devices.
  Future<XexusReceipt<T>> coap<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'coap', path: path, payload: payload, modifiers: modifiers);
  }

  /// [iot] Streams microsecond-stamped time-series records directly into the Vault.
  Future<XexusReceipt<T>> iot<T>(String path, dynamic payload,
      {XexusModifiers? modifiers}) {
    return execute<T>(
        intent: 'iot', path: path, payload: payload, modifiers: modifiers);
  }

  /// Gracefully close the persistent streaming tunnel and clean up resources.
  void dispose() {
    _pipe?.close();
    _connectionStateController.close();
    _pending.clear();
    _subscriptions.clear();
    _cache.clear();
    _offlineQueue.clear();
  }
}
