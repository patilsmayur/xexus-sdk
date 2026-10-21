# Xexus Universal Multi-Language SDK (Client Monorepo)

**Version:** 2.0.0-Universal | **Edition:** Zero-Dependency Black Box Stealth | **License:** Proprietary & Strictly Confidential

---

## 1. Executive Dual-Role Topology

The **Xexus Universal SDK** separates network traffic and execution semantics into two distinct domains across all 6 target languages:

1. **The Frontend (Edge Consumer - `XexusEdge`):**
   - **Target Environments:** Web browsers, mobile apps (React Native, iOS, Android), desktop applications, IoT edge clients.
   - **Network Pipe:** Connects to the **Xexus Edge Tunnel** using secure multiplexed pipes (`XexusSecurePipe`) and authenticates via User Tokens (`XEXUS_API_KEY`).
   - **Role:** Initiates queries, dispatches remote executions (`call:`), and listens to real-time streams (`live:`).
   - **Client Modifiers:** `@queue`, `@cache`, `@latest`, `@retry`.

2. **The Backend (Mesh Worker - `XexusMeshWorker`):**
   - **Target Environments:** Secure server runtimes (Spring Boot, Java 17+, FastAPI, Django, Node.js, Go microservices, Ktor).
   - **Network Pipe:** Connects directly to the internal **Xexus Mesh Engine** via raw high-throughput TCP links (`XexusMeshLink`) and authenticates via Master Service Keys (`XEXUS_SERVICE_KEY`).
   - **Role:** Executes business logic, processes incoming matrix calls via decorators/handlers (`@worker.handle(...)`), and broadcasts synchronized pulses (`worker.emit(...)`).
   - **Server Modifiers:** `@safe`, `@defer`, `@sync`, `@trx`.

---

## 2. Directory Layout: The 7-Ecosystem Monorepo

```text
xexus-clients/
├── schema/
│   ├── matrix.json                         # SSoT: 22 Universal Intents
│   └── modifiers.json                      # SSoT: 17 Advanced Modifiers
├── generator/
│   ├── bin/codegen.js                      # Automated CodeGen & Bundler
│   └── bin/verify-all.js                   # 19-Suite Automated Verification Runner
├── packages/
│   ├── flutter/                            # Pub: xexus_flutter (Flutter & Dart Cross-Platform)
│   │   ├── lib/
│   │   │   ├── xexus_flutter.dart          # Main library export
│   │   │   └── src/                        # Core Edge client, types, storage, validation
│   │   ├── example/                        # Reactive Flutter dashboard demo app
│   │   ├── test/                           # Flutter unit test suite
│   │   └── pubspec.yaml                    # Dart 3.0+ & Flutter SDK manifest
│   ├── java/                               # Maven: com.xexus:xexus-java (Enterprise Java 17+)
│   │   ├── src/main/java/com/xexus/
│   │   │   ├── edge/XexusEdge.java         # Edge Consumer (Spring / Quarkus / Android)
│   │   │   └── worker/XexusMeshWorker.java # Mesh Worker (Spring Boot Services)
│   │   ├── src/test/java/com/xexus/        # Standalone Java test suite
│   │   └── pom.xml                         # Zero external dependencies
│   ├── typescript/                         # NPM: @xexus/client (Full-Stack)
│   │   ├── dist/
│   │   │   ├── index.js                    # Minified & Mangled Zero-Dependency Bundle
│   │   │   └── index.d.ts                  # Universal Type Declarations
│   │   ├── src/edge/ & src/worker/         # TypeScript Source
│   │   └── package.json                    # Zero external dependencies: "dependencies": {}
│   ├── python/                             # PyPI: xexus (Full-Stack)
│   │   ├── xexus/edge/ & xexus/worker/     # Python Source
│   │   ├── xexus/__init__.pyi & py.typed   # Strict Type Hints & PEP 561
│   │   └── pyproject.toml                  # Zero external dependencies: dependencies = []
│   ├── go/                                 # Go: xexus-client-go (High-Performance Backend)
│   │   ├── client.go & worker.go           # Pure Go standard library implementation
│   │   ├── client_test.go                  # Native Go unit test suite
│   │   └── go.mod                          # Zero external third-party dependencies
│   ├── kotlin/                             # Maven: com.xexus.client (Full-Stack)
│   │   ├── src/main/kotlin/com/xexus/      # Kotlin Coroutines & Flows
│   │   └── build.gradle.kts                # Zero external protocol dependencies
│   └── swift/                              # SPM: XexusClient (Frontend Focused)
│       ├── Sources/XexusClient/Edge/       # Swift Concurrency actor
│       └── Package.swift                   # Zero external dependencies
```

---

## 3. Developer Quickstart by Language

### A. Java (`com.xexus:xexus-java`)

#### Frontend Edge Consumer (Spring Boot / Android / Quarkus)
```java
import com.xexus.edge.XexusEdge;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

// Automatically connects via XEXUS_EDGE_URL or default pipe
XexusEdge api = new XexusEdge("xexus://us-east-1.edge");

// Request remote execution with modifiers
CompletableFuture<Map<String, Object>> receipt = api.call("orders/checkout", Map.of(
    "item_id", "SKU-99",
    "amount", 4999
));

receipt.thenAccept(r -> System.out.println("Receipt: " + r));
```

#### Backend Mesh Worker (Enterprise Java / Spring Boot)
```java
import com.xexus.worker.XexusMeshWorker;
import java.util.Map;

XexusMeshWorker worker = new XexusMeshWorker();

// Register handler for incoming checkout calls
worker.handle("orders/checkout", payload -> {
    String itemId = (String) payload.get("item_id");
    
    // Broadcast pulse to active screens
    worker.emit("sync/inventory/" + itemId, Map.of("status", "sold"));
    
    return Map.of("status", "success", "tx_id", "tx_java_882");
});

worker.start();
```

---

### B. TypeScript (`@xexus/client`)

#### Frontend Edge Consumer (React / React Native / Browser)
```typescript
import { XexusEdge } from '@xexus/client';

const api = new XexusEdge();

const receipt = await api.call('orders/checkout', {
  item_id: 'SKU-99',
  amount: 4999
}, {
  trx: true,
  alert: 'user_88'
});

const unsubscribe = api.live('chat/room_101', (message) => {
  console.log("New Message:", message);
});
```

#### Backend Mesh Worker (Node.js / Bun)
```typescript
import { XexusMeshWorker } from '@xexus/client';

const worker = new XexusMeshWorker();

worker.handle('orders/checkout', async (payload) => {
  const { item_id, amount } = payload;
  await worker.emit(`sync/inventory/${item_id}`, { status: 'sold' });
  return { status: 'success', tx_id: 'tx_7721' };
});

worker.start();
```

---

### C. Python (`xexus`)

#### Backend Mesh Worker (FastAPI / Django)
```python
from xexus.worker import XexusMeshWorker

worker = XexusMeshWorker()

@worker.handle("orders/checkout")
async def process_checkout(payload):
    item = payload.get("item_id")
    await worker.emit(f"sync/inventory/{item}", {"status": "sold"})
    return {"status": "success", "tx_id": "tx_88192"}

worker.start()
```

---

### D. Go (`xexus-client-go`)

#### Go Microservice Edge & Worker
```go
package main

import (
    "fmt"
    "xexus-client-go"
)

func main() {
    // Edge Consumer
    edge := xexus.NewXexusEdge("xexus://us-east-1.edge")
    res, _ := edge.Call("orders/checkout", map[string]any{"item_id": "SKU-99"})
    fmt.Println("Result:", res)

    // Mesh Worker
    worker := xexus.NewXexusMeshWorker()
    worker.Handle("orders/checkout", func(payload map[string]any) (map[string]any, error) {
        return map[string]any{"status": "success"}, nil
    })
}
```

---

### E. Kotlin (`com.xexus.client`)

#### Android Jetpack Compose Coroutine Client
```kotlin
import com.xexus.edge.XexusEdge
import kotlinx.coroutines.runBlocking

val api = XexusEdge("xexus://us-east-1.edge")

runBlocking {
    val receipt = api.call("orders/checkout", mapOf("item_id" to "SKU-99", "amount" to 4999))
    println("Order Receipt: $receipt")
}
```

---

### F. Swift (`XexusClient`)

#### iOS / macOS Swift Concurrency Actor
```swift
import XexusClient

let api = XexusEdge(endpoint: "xexus://us-east-1.edge")

Task {
    let receipt = try await api.call(
        path: "orders/checkout",
        payload: ["item_id": "SKU-99", "amount": 4999]
    )
    print("Received receipt:", receipt)
}
```

---

### G. Flutter & Dart (`xexus_flutter`)

#### Cross-Platform Edge Consumer (Android, iOS, Web, Desktop)
```dart
import 'package:xexus_flutter/xexus_flutter.dart';

// Automatically connects to Xexus Edge via XEXUS_EDGE_URL or custom endpoint
final api = XexusEdge(endpoint: 'ws://155.248.219.168:80/edge/ws');

void checkout() async {
  final receipt = await api.call(
    'orders/checkout',
    {'item_id': 'SKU-99', 'amount': 4999},
    modifiers: const XexusModifiers(
      safe: 'order_tx_9981', // Idempotency
      retry: true,           // Automatic retry on mobile Wi-Fi drop
    ),
  );
  print('Received receipt: ${receipt.result}');
}
```

---

## 4. Black Box Stealth & Obfuscation Guarantees

1. **Zero External Dependencies Across All Package Manifests:**
   - Flutter: [`pubspec.yaml`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/flutter/pubspec.yaml) for Dart 3.0+ & Flutter SDK.
   - Java: [`pom.xml`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/java/pom.xml) with empty `<dependencies>`.
   - TypeScript: [`package.json`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/typescript/package.json) with `"dependencies": {}`.
   - Python: [`pyproject.toml`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/python/pyproject.toml) with `dependencies = []`.
   - Go: [`go.mod`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/go/go.mod) with standard library only.
   - Kotlin: [`build.gradle.kts`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/kotlin/build.gradle.kts) with stdlib only.
   - Swift: [`Package.swift`](file:///c:/projects/Nexus%20Go/xexus-clients/packages/swift/Package.swift) with empty dependencies.
2. **Byte-Array Link Obfuscation:**
   - Raw protocol schemes (`wss://`, `ws://`, `tcp://`) are completely absent from code and compiled string tables. Reconstructed in memory via byte arrays (`[119, 115, 115, 58, 47, 47]`).
3. **Transport Masking:**
   - Transports encapsulated inside `XexusSecurePipe` and `XexusMeshLink`.
   - Packets strictly branded as `XexusFrame` and `XexusMeshPulse`.
