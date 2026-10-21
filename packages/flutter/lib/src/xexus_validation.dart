// ==============================================================================
// XEXUS MATRIX VALIDATION ENGINE (lib/src/xexus_validation.dart)
// System: Xexus Universal Flutter SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'xexus_types.dart';

class XexusValidation {
  static const Set<String> validIntents = {
    // Core CRUD
    'get', 'create', 'update', 'replace', 'drop', 'inspect',
    // Real-Time
    'live', 'feed', 'signal',
    // RPC / Graph
    'query', 'mutate', 'sub', 'call',
    // Bus & Ingress
    'emit', 'listen', 'bridge', 'hook',
    // Specialized & Legacy
    'sql', 'soap', 'blob', 'storage', 'raw',
  };

  static const Set<String> readOnlyIntents = {
    'get', 'inspect', 'live', 'feed', 'listen', 'sub', 'query',
  };

  /// Validates an outbound intent request and its modifiers against the Matrix SSoT.
  static void validateRequest({
    required String intent,
    required String path,
    dynamic payload,
    XexusModifiers? modifiers,
  }) {
    final lowerIntent = intent.toLowerCase().trim();

    // 1. Verify intent exists in Universal Paradigm Matrix
    if (!validIntents.contains(lowerIntent)) {
      throw XexusException(
        "Invalid matrix intent '$intent'. Must be one of the 22 canonical intents.",
        code: 'INVALID_INTENT',
      );
    }

    // 2. Path validation
    if (path.isEmpty && lowerIntent != 'sql') {
      throw XexusException(
        "Resource path cannot be empty for intent '$intent'.",
        code: 'INVALID_PATH',
      );
    }

    if (modifiers == null) return;

    // 3. Modifiers conflict check: @alert and @wake are mutually exclusive
    if (modifiers.alert != null && modifiers.wake != null) {
      throw XexusException(
        "Cannot specify both @alert (visible banner) and @wake (silent background).",
        code: 'CONFLICT_ALERT_WAKE',
      );
    }

    // 4. Modifiers conflict check: @latest and @queue are mutually exclusive
    if (modifiers.latest == true && modifiers.queue == true) {
      throw XexusException(
        "Cannot specify both @latest (drop-tail LIFO) and @queue (lossless FIFO queue).",
        code: 'CONFLICT_LATEST_QUEUE',
      );
    }

    // 5. Incompatibility: @trx requires mutating intent
    if (modifiers.trx == true && readOnlyIntents.contains(lowerIntent)) {
      throw XexusException(
        "@trx atomic dual-write transaction requires a mutating intent (e.g. create, update, mutate).",
        code: 'INCOMPATIBLE_TRX_READONLY',
      );
    }

    // 6. Incompatibility: @sync requires mutating intent
    if (modifiers.sync == true && readOnlyIntents.contains(lowerIntent)) {
      throw XexusException(
        "@sync reactive invalidation pulse requires a mutating intent.",
        code: 'INCOMPATIBLE_SYNC_READONLY',
      );
    }

    // 7. Boundaries: @limit between 1 and 10000
    if (modifiers.limit != null) {
      if (modifiers.limit! < 1 || modifiers.limit! > 10000) {
        throw XexusException(
          "@limit must be between 1 and 10000. Provided: ${modifiers.limit}",
          code: 'INVALID_LIMIT',
        );
      }
    }

    // 8. Boundaries: @offset >= 0
    if (modifiers.offset != null && modifiers.offset! < 0) {
      throw XexusException(
        "@offset cannot be negative. Provided: ${modifiers.offset}",
        code: 'INVALID_OFFSET',
      );
    }

    // 9. Conflict: @defer with synchronous pagination/projection
    if (modifiers.defer == true) {
      if (modifiers.limit != null ||
          modifiers.offset != null ||
          modifiers.projection != null) {
        throw XexusException(
          "Cannot combine asynchronous @defer with synchronous payload modifiers (@limit, @offset, @projection).",
          code: 'CONFLICT_DEFER_SYNC_PAYLOAD',
        );
      }
    }
  }
}
