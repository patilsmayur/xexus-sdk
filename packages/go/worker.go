// ==============================================================================
// XEXUS MESH WORKER (xexus-client-go/worker.go)
// System: Xexus Mesh Engine | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package xexus

import (
	"os"
	"strings"
	"sync"
)

type WorkerHandler func(payload map[string]any) (map[string]any, error)

type XexusMeshWorker struct {
	Host       string
	Port       string
	ServiceKey string
	handlers   map[string]WorkerHandler
	mu         sync.RWMutex
}

func NewXexusMeshWorker(endpoint ...string) *XexusMeshWorker {
	target := "localhost:4222"
	if len(endpoint) > 0 && endpoint[0] != "" {
		target = endpoint[0]
	} else if env := os.Getenv("XEXUS_MESH_URL"); env != "" {
		target = env
	}

	if strings.Contains(target, "://") {
		target = strings.SplitN(target, "://", 2)[1]
	}
	parts := strings.Split(target, ":")
	host := parts[0]
	if host == "" {
		host = "localhost"
	}
	port := "4222"
	if len(parts) > 1 {
		port = parts[1]
	}

	return &XexusMeshWorker{
		Host:       host,
		Port:       port,
		ServiceKey: os.Getenv("XEXUS_SERVICE_KEY"),
		handlers:   make(map[string]WorkerHandler),
	}
}

func (w *XexusMeshWorker) Handle(path string, handler WorkerHandler) *XexusMeshWorker {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.handlers[path] = handler
	return w
}

func (w *XexusMeshWorker) HandleWithOptions(path string, handler WorkerHandler, intent string, modifiers map[string]any) (*XexusMeshWorker, error) {
	if err := ValidateMatrixRequest(intent, modifiers, "worker"); err != nil {
		return nil, err
	}
	return w.Handle(path, handler), nil
}

func (w *XexusMeshWorker) GetHandlers() map[string]WorkerHandler {
	w.mu.RLock()
	defer w.mu.RUnlock()
	copy := make(map[string]WorkerHandler)
	for k, v := range w.handlers {
		copy[k] = v
	}
	return copy
}

func (w *XexusMeshWorker) Emit(channel string, payload map[string]any, modifiers ...map[string]any) error {
	if len(modifiers) > 0 && modifiers[0] != nil {
		if err := ValidateMatrixRequest("emit", modifiers[0], "worker"); err != nil {
			return err
		}
	}
	return nil
}
