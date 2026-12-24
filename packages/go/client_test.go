package xexus

import (
	"testing"
)

func TestXexusEdge(t *testing.T) {
	edgeDef := NewXexusEdge()
	if edgeDef.Endpoint != "ws://localhost:8084/edge/ws" {
		t.Fatalf("expected ws://localhost:8084/edge/ws, got %s", edgeDef.Endpoint)
	}

	edgeProp := NewXexusEdge("xexus://us-east-1.edge")
	if edgeProp.Endpoint != "wss://us-east-1.edge" {
		t.Fatalf("expected wss://us-east-1.edge, got %s", edgeProp.Endpoint)
	}

	resp, err := edgeProp.Call("orders/checkout", map[string]any{"item_id": "SKU-99"})
	if err != nil {
		t.Fatalf("Call failed: %v", err)
	}
	if resp["status"] != "success" || resp["intent"] != "call" {
		t.Fatalf("unexpected response: %v", resp)
	}
}

func TestXexusWorker(t *testing.T) {
	worker := NewXexusMeshWorker("localhost:4222")
	if worker.Host != "localhost" || worker.Port != "4222" {
		t.Fatalf("worker config mismatch: %s:%s", worker.Host, worker.Port)
	}

	worker.Handle("orders/checkout", func(payload map[string]any) (map[string]any, error) {
		return map[string]any{"status": "processed"}, nil
	})

	handlers := worker.GetHandlers()
	if _, ok := handlers["orders/checkout"]; !ok {
		t.Fatalf("handler not registered")
	}
}

func TestPackageValidation(t *testing.T) {
	// 1. Unknown intent
	if err := ValidateMatrixRequest("unknown_xyz", nil); err == nil {
		t.Fatalf("expected error for unknown intent")
	}

	// 2. Conflicting @alert + @wake
	if err := ValidateMatrixRequest("call", map[string]any{"alert": "token1", "wake": "token2"}); err == nil {
		t.Fatalf("expected error for @alert + @wake conflict")
	}

	// 3. Conflicting @latest + @queue
	if err := ValidateMatrixRequest("feed", map[string]any{"latest": true, "queue": true}); err == nil {
		t.Fatalf("expected error for @latest + @queue conflict")
	}

	// 4. Conflicting @defer + @paginate / @projection
	if err := ValidateMatrixRequest("mutate", map[string]any{"defer": true, "limit": 10}); err == nil {
		t.Fatalf("expected error for @defer + @limit conflict")
	}

	// 5. Incompatible @trx on read-only
	if err := ValidateMatrixRequest("get", map[string]any{"trx": true}); err == nil {
		t.Fatalf("expected error for @trx on get")
	}

	// 6. Incompatible @sync on read-only
	if err := ValidateMatrixRequest("query", map[string]any{"sync": true}); err == nil {
		t.Fatalf("expected error for @sync on query")
	}

	// 7. Invalid @limit
	if err := ValidateMatrixRequest("get", map[string]any{"limit": -5}); err == nil {
		t.Fatalf("expected error for negative limit")
	}

	// 8. Invalid @offset
	if err := ValidateMatrixRequest("get", map[string]any{"offset": -1}); err == nil {
		t.Fatalf("expected error for negative offset")
	}

	// 9. Edge Execute enforces this directly at package level
	edge := NewXexusEdge()
	if _, err := edge.Execute("get", "vault/records", nil, map[string]any{"trx": true}); err == nil {
		t.Fatalf("expected edge.Execute to reject incompatible @trx on get")
	}

	// 10. Worker fail-fast modifier validation
	worker := NewXexusMeshWorker("localhost:4222")
	if _, err := worker.HandleWithOptions("orders/checkout", func(p map[string]any) (map[string]any, error) { return p, nil }, "call", map[string]any{"cache": 60}); err == nil {
		t.Fatalf("expected worker.HandleWithOptions to reject edge-only @cache")
	}

	if err := worker.Emit("events/alert", map[string]any{"msg": "hi"}, map[string]any{"queue": true}); err == nil {
		t.Fatalf("expected worker.Emit to reject edge-only @queue")
	}
}
