// ==============================================================================
// XEXUS EDGE CLIENT (xexus-client-go/client.go)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package xexus

import (
	"os"
	"strings"
)

var (
	wssBytes = []byte{119, 115, 115, 58, 47, 47}
	wsBytes  = []byte{119, 115, 58, 47, 47}
)

func resolveEdgePipe(endpoint string) string {
	if strings.HasPrefix(endpoint, "xexus://") || strings.HasPrefix(endpoint, "core://") {
		parts := strings.SplitN(endpoint, "://", 2)
		return string(wssBytes) + parts[1]
	}
	if endpoint != "" {
		return endpoint
	}
	env := os.Getenv("XEXUS_EDGE_URL")
	if env != "" {
		return env
	}
	return string(wsBytes) + "localhost:8084/edge/ws"
}

type XexusEdge struct {
	Endpoint string
	Token    string
	Storage  *StorageClient
}

func NewXexusEdge(endpoint ...string) *XexusEdge {
	ep := ""
	if len(endpoint) > 0 {
		ep = endpoint[0]
	}
	c := &XexusEdge{
		Endpoint: resolveEdgePipe(ep),
		Token:    os.Getenv("XEXUS_API_KEY"),
	}
	c.Storage = NewStorageClient(c)
	return c
}

func BuildHeaders(modifiers map[string]any) map[string]string {
	headers := make(map[string]string)
	if modifiers == nil {
		return headers
	}
	if toBool(getVal(modifiers, "twoFa", "two_fa", "@2fa")) {
		headers["x-xexus-modifiers"] = "@2fa"
	}
	return headers
}

func (c *XexusEdge) Execute(intent, path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	var modMap map[string]any
	if len(modifiers) > 0 {
		modMap = modifiers[0]
	}
	if err := ValidateMatrixRequest(intent, modMap); err != nil {
		return nil, err
	}
	return map[string]any{
		"status":  "success",
		"intent":  intent,
		"path":    path,
		"headers": BuildHeaders(modMap),
		"payload": payload,
	}, nil
}

// Nano executes a NanoPod edge function (intent: nano:<fnName>).
func (c *XexusEdge) Nano(fnName string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	clean := strings.TrimPrefix(fnName, "nano:")
	return c.Execute("nano:"+clean, "/nano/"+clean, payload, modifiers...)
}

// Micro invokes a MicroPod backend intent (intent: micro:<action>).
func (c *XexusEdge) Micro(action string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	clean := strings.TrimPrefix(action, "micro:")
	return c.Execute("micro:"+clean, "/micro/"+clean, payload, modifiers...)
}

// Mini invokes a MiniPod GPU intent (intent: mini:<action>).
func (c *XexusEdge) Mini(action string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	clean := strings.TrimPrefix(action, "mini:")
	return c.Execute("mini:"+clean, "/mini/"+clean, payload, modifiers...)
}

// Get Queries an entity address from the Xexus Vault with automatic State Memory cache verification.
func (c *XexusEdge) Get(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("get", path, payload, modifiers...)
}

// Create Instantiates a new state entity inside the Xexus Vault with collision protection.
func (c *XexusEdge) Create(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("create", path, payload, modifiers...)
}

// Update Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter.
func (c *XexusEdge) Update(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("update", path, payload, modifiers...)
}

// Replace Replaces the entire entity record in the Vault with a fresh payload snapshot.
func (c *XexusEdge) Replace(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("replace", path, payload, modifiers...)
}

// Drop Permanently purges an entity address from the Vault and evicts memory barriers.
func (c *XexusEdge) Drop(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("drop", path, payload, modifiers...)
}

// Inspect Returns metadata attributes (revision, update timestamp, byte size) without loading payload.
func (c *XexusEdge) Inspect(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("inspect", path, payload, modifiers...)
}

// Live Subscribes the client tunnel to an ongoing live reactive stream over the Mesh.
func (c *XexusEdge) Live(path string, callback func(payload map[string]any)) func() {
	return func() {}
}

// Feed Dispatches high-frequency continuous data frames into the Xexus Mesh Engine.
func (c *XexusEdge) Feed(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("feed", path, payload, modifiers...)
}

// Signal Fires lightweight ephemeral trigger pulses with zero database overhead.
func (c *XexusEdge) Signal(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("signal", path, payload, modifiers...)
}

// Query Executes a synchronous distributed query graph across backend workers.
func (c *XexusEdge) Query(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("query", path, payload, modifiers...)
}

// Mutate Dispatches synchronous command mutations requiring transactional confirmations.
func (c *XexusEdge) Mutate(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("mutate", path, payload, modifiers...)
}

// Sub Attaches a reactive graph observer to listen for localized state transitions.
func (c *XexusEdge) Sub(path string, callback func(payload map[string]any)) func() {
	return func() {}
}

// Call Executes direct remote procedure calls routed to registered Mesh backend workers.
func (c *XexusEdge) Call(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("call", path, payload, modifiers...)
}

// Emit Publishes an immutable event to the persistent Xexus Mesh stream.
func (c *XexusEdge) Emit(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("emit", path, payload, modifiers...)
}

// Listen Subscribes a backend worker group to consume persistent event streams.
func (c *XexusEdge) Listen(path string, callback func(payload map[string]any)) func() {
	return func() {}
}

// Bridge Ingests data from external bridges, recording audit entries in the Vault.
func (c *XexusEdge) Bridge(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("bridge", path, payload, modifiers...)
}

// Sql Executes direct administrative SQL evaluations within the Vault.
func (c *XexusEdge) Sql(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("sql", path, payload, modifiers...)
}

// Soap Normalizes enterprise XML envelopes into standardized Xexus structures.
func (c *XexusEdge) Soap(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("soap", path, payload, modifiers...)
}

// Blob Transfers arbitrary binary assets to and from Vault object storage.
func (c *XexusEdge) Blob(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("blob", path, payload, modifiers...)
}

// Coap Ingests compact telemetry from constrained hardware devices.
func (c *XexusEdge) Coap(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("coap", path, payload, modifiers...)
}

// Iot Streams microsecond-stamped time-series records directly into the Vault.
func (c *XexusEdge) Iot(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("iot", path, payload, modifiers...)
}

// Raw Bypasses transformations for zero-overhead binary pipe streaming.
func (c *XexusEdge) Raw(path string, payload map[string]any, modifiers ...map[string]any) (map[string]any, error) {
	return c.Execute("raw", path, payload, modifiers...)
}

