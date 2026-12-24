package com.xexus;

import com.xexus.edge.XexusEdge;
import com.xexus.edge.XexusValidationError;
import com.xexus.edge.XexusModifierConflictError;
import com.xexus.worker.XexusMeshWorker;

import java.util.*;
import java.util.concurrent.CompletableFuture;

public class TestXexusJava {
    public static void main(String[] args) throws Exception {
        System.out.println("[TEST] Starting Xexus Java SDK Test Suite...");

        // 1. Dynamic Endpoint Obfuscation
        XexusEdge defaultEdge = new XexusEdge();
        assert defaultEdge.getEndpoint().equals("ws://localhost:8084/edge/ws") : "Default pipe must resolve to ws://localhost:8084/edge/ws";

        XexusEdge proprietaryEdge = new XexusEdge("xexus://us-east-1.edge");
        assert proprietaryEdge.getEndpoint().equals("wss://us-east-1.edge") : "Proprietary scheme must resolve to wss://us-east-1.edge";
        System.out.println("  [PASS] Java link obfuscation verified.");

        // 2. Intent Execution
        Map<String, Object> payload = new HashMap<>();
        payload.put("item_id", "SKU-99");
        payload.put("amount", 4999);

        CompletableFuture<Map<String, Object>> future = proprietaryEdge.call("orders/checkout", payload);
        Map<String, Object> result = future.get();
        assert "success".equals(result.get("status")) : "Status must be success";
        assert "call".equals(result.get("intent")) : "Intent must be call";
        assert "orders/checkout".equals(result.get("path")) : "Path must match";
        System.out.println("  [PASS] Java async execution of matrix intent verified.");

        // 3. Package-Level Matrix Intent and Modifier Validation
        System.out.println("[TEST] Verifying Java package validation rules...");
        
        // 3a. Unknown intent
        try {
            XexusEdge.validateMatrixRequest("unknown_intent_xyz", null);
            assert false : "Must throw on unknown intent";
        } catch (XexusValidationError e) {
            assert "UNKNOWN_INTENT".equals(e.getCode()) : "Expected UNKNOWN_INTENT";
        }

        // 3b. Conflicting alert + wake
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("alert", "token1");
            mods.put("wake", "token2");
            XexusEdge.validateMatrixRequest("call", mods);
            assert false : "Must throw on alert + wake";
        } catch (XexusValidationError e) {
            assert "CONFLICT_ALERT_WAKE".equals(e.getCode()) : "Expected CONFLICT_ALERT_WAKE";
        }

        // 3c. Conflicting latest + queue
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("latest", true);
            mods.put("queue", true);
            XexusEdge.validateMatrixRequest("feed", mods);
            assert false : "Must throw on latest + queue";
        } catch (XexusValidationError e) {
            assert "CONFLICT_LATEST_QUEUE".equals(e.getCode()) : "Expected CONFLICT_LATEST_QUEUE";
        }

        // 3d. Conflicting defer + limit
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("defer", true);
            mods.put("limit", 20);
            XexusEdge.validateMatrixRequest("mutate", mods);
            assert false : "Must throw on defer + limit";
        } catch (XexusValidationError e) {
            assert "CONFLICT_DEFER_SYNC_PAYLOAD".equals(e.getCode()) : "Expected CONFLICT_DEFER_SYNC_PAYLOAD";
        }

        // 3e. Incompatible trx on read-only (get)
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("trx", true);
            XexusEdge.validateMatrixRequest("get", mods);
            assert false : "Must throw on trx with get";
        } catch (XexusValidationError e) {
            assert "INCOMPATIBLE_TRX_READONLY".equals(e.getCode()) : "Expected INCOMPATIBLE_TRX_READONLY";
        }

        // 3f. Incompatible sync on read-only (query)
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("sync", true);
            XexusEdge.validateMatrixRequest("query", mods);
            assert false : "Must throw on sync with query";
        } catch (XexusValidationError e) {
            assert "INCOMPATIBLE_SYNC_READONLY".equals(e.getCode()) : "Expected INCOMPATIBLE_SYNC_READONLY";
        }

        // 3g. Invalid limit (-5)
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("limit", -5);
            XexusEdge.validateMatrixRequest("get", mods);
            assert false : "Must throw on negative limit";
        } catch (XexusValidationError e) {
            assert "INVALID_LIMIT".equals(e.getCode()) : "Expected INVALID_LIMIT";
        }

        // 3h. Invalid offset (-1)
        try {
            Map<String, Object> mods = new HashMap<>();
            mods.put("offset", -1);
            XexusEdge.validateMatrixRequest("get", mods);
            assert false : "Must throw on negative offset";
        } catch (XexusValidationError e) {
            assert "INVALID_OFFSET".equals(e.getCode()) : "Expected INVALID_OFFSET";
        }
        System.out.println("  [PASS] All 8 Java package-level validation rules verified.");

        // 4. Worker routing
        XexusMeshWorker worker = new XexusMeshWorker("localhost:4222", "key_99");
        assert worker.getHost().equals("localhost") : "Host must be localhost";
        assert worker.getPort() == 4222 : "Port must be 4222";

        worker.handle("orders/checkout", p -> {
            Map<String, Object> resp = new HashMap<>();
            resp.put("status", "processed");
            resp.put("item", p.get("item_id"));
            return resp;
        });

        assert worker.getHandlers().containsKey("orders/checkout") : "Worker must contain route";
        Map<String, Object> processed = worker.getHandlers().get("orders/checkout").apply(payload);
        assert "processed".equals(processed.get("status")) : "Handler must process";
        assert "SKU-99".equals(processed.get("item")) : "Handler must return item";

        // 5. Worker Fail-Fast validation
        try {
            Map<String, Object> badMods = new HashMap<>();
            badMods.put("cache", 60);
            worker.handle("orders/checkout", "call", badMods, p -> p);
            assert false : "Worker must throw on @cache";
        } catch (XexusModifierConflictError e) {
            assert "SCOPE_VIOLATION_WORKER".equals(e.getCode()) : "Expected SCOPE_VIOLATION_WORKER";
        }

        try {
            Map<String, Object> badEmit = new HashMap<>();
            badEmit.put("queue", true);
            worker.emit("events/alert", payload, badEmit);
            assert false : "Worker emit must throw on @queue";
        } catch (XexusModifierConflictError e) {
            assert "SCOPE_VIOLATION_WORKER".equals(e.getCode()) : "Expected SCOPE_VIOLATION_WORKER";
        }
        System.out.println("  [PASS] Java backend worker fail-fast validation verified.");
        System.out.println("\n>>> ALL JAVA SDK TESTS PASSED <<<\n");
    }
}
