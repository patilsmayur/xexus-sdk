// ==============================================================================
// XEXUS FLUTTER SDK TEST SUITE (test/xexus_flutter_test.dart)
// System: Xexus Universal Flutter SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import 'package:flutter_test/flutter_test.dart';
import 'package:xexus_flutter/xexus_flutter.dart';

void main() {
  group('Xexus Universal Matrix - SSoT Validation', () {
    test('Recognizes all 22 canonical Matrix intents', () {
      const intents = [
        'get', 'create', 'update', 'replace', 'drop', 'inspect',
        'live', 'feed', 'signal',
        'query', 'mutate', 'sub', 'call',
        'emit', 'listen', 'bridge', 'hook',
        'sql', 'soap', 'blob', 'storage', 'raw'
      ];

      for (final i in intents) {
        expect(
          () => XexusValidation.validateRequest(intent: i, path: 'test/path'),
          returnsNormally,
          reason: 'Intent $i should be valid',
        );
      }
    });

    test('Rejects unrecognized / foreign intents', () {
      expect(
        () => XexusValidation.validateRequest(
            intent: 'rest_post', path: 'test/path'),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INVALID_INTENT'))),
      );
    });

    test('Rejects empty path for non-sql intents', () {
      expect(
        () => XexusValidation.validateRequest(intent: 'get', path: ''),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INVALID_PATH'))),
      );
    });
  });

  group('Xexus 17 Modifiers & Conflict Enforcement', () {
    test('Throws CONFLICT_ALERT_WAKE when both @alert and @wake are set', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'call',
          path: 'orders/submit',
          modifiers: const XexusModifiers(
            alert: 'dev_token_123',
            wake: 'dev_token_456',
          ),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('CONFLICT_ALERT_WAKE'))),
      );
    });

    test('Throws CONFLICT_LATEST_QUEUE when both @latest and @queue are set', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'call',
          path: 'sensors/stream',
          modifiers: const XexusModifiers(
            latest: true,
            queue: true,
          ),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('CONFLICT_LATEST_QUEUE'))),
      );
    });

    test('Throws INCOMPATIBLE_TRX_READONLY when @trx is used on read-only intent', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'get',
          path: 'users/profile',
          modifiers: const XexusModifiers(trx: true),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INCOMPATIBLE_TRX_READONLY'))),
      );
    });

    test('Throws INCOMPATIBLE_SYNC_READONLY when @sync is used on read-only intent', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'inspect',
          path: 'vault/status',
          modifiers: const XexusModifiers(sync: true),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INCOMPATIBLE_SYNC_READONLY'))),
      );
    });

    test('Enforces @limit boundaries (1 to 10000)', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'get',
          path: 'vault/records',
          modifiers: const XexusModifiers(limit: 0),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INVALID_LIMIT'))),
      );

      expect(
        () => XexusValidation.validateRequest(
          intent: 'get',
          path: 'vault/records',
          modifiers: const XexusModifiers(limit: 10001),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INVALID_LIMIT'))),
      );

      expect(
        () => XexusValidation.validateRequest(
          intent: 'get',
          path: 'vault/records',
          modifiers: const XexusModifiers(limit: 500),
        ),
        returnsNormally,
      );
    });

    test('Rejects negative @offset values', () {
      expect(
        () => XexusValidation.validateRequest(
          intent: 'get',
          path: 'vault/records',
          modifiers: const XexusModifiers(offset: -5),
        ),
        throwsA(isA<XexusException>().having(
            (e) => e.code, 'code', equals('INVALID_OFFSET'))),
      );
    });
  });

  group('Xexus Obfuscation & Wire Protocol', () {
    test('Decodes stealth byte sequences accurately', () {
      expect(XexusObfuscation.decodeWss(), equals('wss://'));
      expect(XexusObfuscation.decodeWs(), equals('ws://'));
      expect(XexusObfuscation.decodeDefaultHost(), equals('localhost:8084/edge/ws'));
    });

    test('Resolves xexus:// custom protocol to secure stream scheme', () {
      final resolved = XexusObfuscation.resolveEndpoint('xexus://edge.xexus.io');
      expect(resolved, equals('wss://edge.xexus.io/edge/ws'));
    });

    test('Serializes XexusFrame and XexusModifiers to JSON', () {
      const mods = XexusModifiers(
        safe: 'idem_key_001',
        sync: true,
        limit: 50,
      );

      final frame = XexusFrame(
        id: 'req_01',
        correlationToken: 'token_01',
        intent: 'create',
        path: 'orders/new',
        payload: {'amount': 99.5},
        modifiers: mods.toJson(),
      );

      final map = frame.toJson();
      expect(map['intent'], equals('create'));
      expect(map['path'], equals('orders/new'));
      expect(map['modifiers']['@safe'], equals('idem_key_001'));
      expect(map['modifiers']['@limit'], equals(50));
    });
  });
}
