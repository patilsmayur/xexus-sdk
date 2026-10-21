# Xexus Flutter Client SDK (`xexus_flutter`)

Official client SDK for Flutter & Dart applications connecting to the **Xexus OS Universal Gateway**.

[![Pub Version](https://img.shields.io/pub/v/xexus_flutter)](https://pub.dev/packages/xexus_flutter)
[![License](https://img.shields.io/badge/license-Proprietary-red.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Android%20%7C%20iOS%20%7C%20Web%20%7C%20macOS%20%7C%20Windows%20%7C%20Linux-blue)](https://flutter.dev)

---

## 1. Overview

The `xexus_flutter` package replaces traditional, high-latency REST APIs with a **persistent, multiplexed streaming socket tunnel (`XexusSecurePipe`)**. 

* **Zero HTTP REST Churn:** Eliminates repetitive TCP and TLS handshakes (saving 250–500 ms per interaction over high-latency WAN links).
* **22 Universal Paradigm Matrix Intents:** Native typed APIs for `get`, `create`, `call`, `sql`, `live`, `feed`, and all matrix operations.
* **17 Advanced Modifiers:** Built-in client-side support for `@safe` (idempotency), `@sync` (reactive pulse), `@cache` (zero-latency in-memory reads), `@latest` (drop-tail LIFO), and `@queue` (lossless offline queue).
* **Direct Pluggable Storage:** Integrated binary blob storage with SHA-256 integrity verification.

---

## 2. Installation

Add `xexus_flutter` to your `pubspec.yaml`:

```yaml
dependencies:
  flutter:
    sdk: flutter
  xexus_flutter: ^2.0.0
```

Then run:
```bash
flutter pub get
```

---

## 3. Quickstart

### Initialize the Edge Client

```dart
import 'package:xexus_flutter/xexus_flutter.dart';

// Automatically connects to Xexus Edge via XEXUS_EDGE_URL or custom endpoint
final edge = XexusEdge(endpoint: 'ws://155.248.219.168:80/edge/ws');

// Listen to stream connection status reactively
edge.onConnectionChanged.listen((isConnected) {
  print('Xexus Edge Stream Online: $isConnected');
});
```

---

## 4. Usage by Feature

### A. High-Speed Compute & Cache Reads (`get`)

```dart
// Request prime calculation with 10-second client cache
final receipt = await edge.get(
  'math/prime_calculate',
  modifiers: const XexusModifiers(
    limit: 1000,
    cache: 10, // Returns in 0.05ms on subsequent calls
  ),
);

print('Primes: ${receipt.result}');
print('Wire RTT: ${receipt.wireDurationMs} ms');
```

---

### B. Committing to Persistent Vault (`create`)

```dart
// Commit new state entity with atomic idempotency barrier
final receipt = await edge.create(
  'vault/record/create',
  {
    'asset_name': 'Mobile Edge Node #1',
    'tier': 'Enterprise Mobile',
    'timestamp': DateTime.now().toIso8601String(),
  },
  modifiers: const XexusModifiers(
    safe: 'order_tx_9981', // Prevents double-submit over unstable mobile Wi-Fi
    sync: true,           // Broadcasts invalidation pulse across the mesh
  ),
);

print('Status: ${receipt.statusCode}'); // 201 CREATED
```

---

### C. Real-Time Streaming Feeds (`live` / `feed`)

```dart
// Subscribe to persistent streaming telemetry
final subscription = edge.live('sys/telemetry', (payload) {
  print('Real-time event received: $payload');
});

// To unsubscribe:
subscription.cancel();
```

---

### D. Executing Remote Worker Tasks (`call`)

```dart
// Dispatch execution to remote Mesh Worker
final receipt = await edge.call(
  'orders/checkout',
  {
    'cart_id': 'CART-771',
    'total': 4999,
  },
  modifiers: const XexusModifiers(
    retry: true,
    maxRetries: 3,
    backoffMs: 400,
  ),
);

print('Checkout Receipt: ${receipt.result}');
```

---

### E. Direct-to-Bucket & Vault File Uploads (`storage`)

```dart
final fileBytes = await File('photo.jpg').readAsBytes();

final result = await edge.storage.uploadBytes(
  filename: 'photo.jpg',
  bytes: fileBytes,
  mimeType: 'image/jpeg',
  options: XexusUploadOptions(
    onProgress: (percentage, sent, total) {
      print('Upload: ${(percentage * 100).toStringAsFixed(1)}%');
    },
  ),
);

print('Upload finalized: ${result['blob_key']}');
```

---

## 5. Supported Matrix Intents

| Intent | Category | Description |
| :--- | :--- | :--- |
| `get` | Core CRUD | Read entity from Vault or State Memory cache |
| `create` | Core CRUD | Commit brand new entity to Persistent Vault |
| `update` | Core CRUD | Partially update attributes of existing entity |
| `replace` | Core CRUD | Completely overwrite existing entity |
| `drop` | Core CRUD | Permanently delete entity from Vault |
| `inspect` | Core CRUD | Inspect schema, version, and metadata |
| `live` | Real-Time | High-frequency telemetry stream |
| `feed` | Real-Time | Ordered persistent event feed stream |
| `signal` | Real-Time | Ephemeral low-overhead control pulse |
| `call` | RPC / Graph | Remote procedural execution on Mesh Worker |
| `query` | RPC / Graph | Graph and composite entity resolution |
| `mutate` | RPC / Graph | Multi-resource atomic state mutation |
| `sub` | RPC / Graph | Reactive graph invalidation subscription |
| `emit` | Bus & Ingress | Publish message to event bus channel |
| `listen` | Bus & Ingress | Subscribe to event bus channel |
| `sql` | Specialized | Direct SQL execution against Persistent Vault fabric |
| `storage` | Specialized | Direct-to-Bucket presigned upload pipeline |

---

## 6. Architecture & License

* **Architecture:** Persistent WebSocket Zero-Copy Multiplexing
* **Edition:** Universal Multi-Language SDK
* **License:** Proprietary & Strictly Confidential • Xexus OS Core Team
