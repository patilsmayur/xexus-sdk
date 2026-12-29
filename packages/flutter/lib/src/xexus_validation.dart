// ==============================================================================
// XEXUS MATRIX VALIDATION ENGINE (lib/src/xexus_validation.dart)
// System: Xexus Universal Flutter SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'xexus_types.dart';

class XexusValidation {
  static const Set<String> validIntents = {
    // Canonical 23 verbs (synced with xexus-core)
    'sql', 'get', 'put', 'create', 'update', 'replace', 'del', 'drop', 'inspect',
    'query', 'mutate',
    'pub', 'sub', 'emit', 'listen', 'live', 'feed', 'signal',
    'call', 'hook', 'blob', 'auth', 'cell',
    // Legacy compatibility
    'bridge', 'soap', 'storage', 'raw',
  };

  static const Set<String> universalModifiers = {
    '@safe', '@sync', '@defer', '@project', '@paginate', '@polybatch', '@batch', '@tx',
    '@compress', '@latest', '@cache', '@raw', '@retry', '@shard', '@audit', '@stream',
    '@pipe', '@2fa', '@rls', '@mtls', '@queue', '@commit', '@ttl', '@priority', '@xemail', '@mfa',
  };

  static const Map<String, String> modifierAliases = {
    '[+]': '@polybatch',
    '@trx': '@tx',
  };

  static const Map<String, List<String>> subIntents = {
    'blob': ['put', 'get', 'del'],
    'auth': ['sign', 'verify', 'revoke'],
    'cell': ['status', 'drain', 'migrate'],
    'drop': ['sub', 'table', 'compute/micropod', 'compute/minipod'],
  };

  static const List<String> serviceNamespaces = [
    'app_auth', 'vault', 'storage', 'billing', 'support', 'cicd', 'project', 'security',
    'orgs', 'org', 'compute', 'domains', 'alerts', 'auth', 'notifications', 'apps',
    'branches', 'xemail', 'diagnostics', 'enclave', 'function', 'projects', 'admin',
    'console', 'db', 'deploy', 'edge', 'sanctum', 'user',
  ];

  static const Set<String> readOnlyIntents = {
    'get', 'inspect', 'live', 'feed', 'listen', 'sub', 'query',
  };

  /// Strictly validates "<intent>:<target> [@modifier...]" (mirrors xexus-core).
  static void validateIntentSyntax(String rawIntent) {
    final trimmed = rawIntent.trim();
    if (trimmed.isEmpty) {
      throw XexusException('Intent cannot be empty.', code: 'MISSING_INTENT');
    }
    final lowerTrimmed = trimmed.toLowerCase();
    if (lowerTrimmed.startsWith('xexus://')) {
      throw XexusException(
        "Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'.",
        code: 'INVALID_SYNTAX',
      );
    }
    if (lowerTrimmed.startsWith('sql:') || lowerTrimmed.startsWith('query:')) {
      return;
    }
    if (rawIntent != trimmed || trimmed.contains('  ')) {
      throw XexusException('Extra spaces are not allowed in intent syntax.', code: 'INVALID_SYNTAX');
    }
    final arrowIdx = trimmed.indexOf('->');
    final directive = arrowIdx >= 0 ? trimmed.substring(0, arrowIdx).trim() : trimmed;
    final parts = directive.split(RegExp(r'\s+')).where((e) => e.isNotEmpty).toList();
    if (parts.isEmpty) {
      throw XexusException('Intent cannot be empty.', code: 'MISSING_INTENT');
    }
    final seen = <String>{};
    for (final tok in parts.skip(1)) {
      final lt = tok.toLowerCase();
      if (!universalModifiers.contains(lt) && !modifierAliases.containsKey(lt)) {
        throw XexusException("Unknown modifier or token '$tok'.", code: 'INVALID_SYNTAX');
      }
      final canon = modifierAliases[lt] ?? lt;
      if (!seen.add(canon)) {
        throw XexusException("Duplicate modifier '$tok'.", code: 'INVALID_SYNTAX');
      }
    }
    if (seen.contains('@2fa') && seen.contains('@mfa')) {
      throw XexusException('Conflicting modifiers: cannot combine @2fa and @mfa.', code: 'CONFLICT_2FA_MFA');
    }
    if (seen.contains('@raw') && seen.contains('@project')) {
      throw XexusException('Conflicting modifiers: @raw cannot be combined with @project.', code: 'CONFLICT_RAW_PROJECT');
    }
  }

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
