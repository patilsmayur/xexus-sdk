// ==============================================================================
// XEXUS PACKAGE-LEVEL MATRIX & MODIFIER VALIDATION (validation.go)
// System: Xexus Client SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package xexus

import (
	"fmt"
	"strconv"
	"strings"
)

var UniversalIntents = []string{
	"get", "create", "update", "replace", "drop", "inspect",
	"live", "feed", "signal",
	"query", "mutate", "sub", "call",
	"emit", "listen", "bridge",
	"sql", "soap", "blob", "coap", "iot", "raw",
}

var readOnlyIntentsMap = map[string]bool{
	"get":     true,
	"inspect": true,
	"live":    true,
	"feed":    true,
	"listen":  true,
	"sub":     true,
	"query":   true,
}

var universalIntentsMap = func() map[string]bool {
	m := make(map[string]bool)
	for _, it := range UniversalIntents {
		m[it] = true
	}
	m["hook"] = true
	m["reply"] = true
	return m
}()

type XexusValidationError struct {
	Code    string
	Message string
}

func (e *XexusValidationError) Error() string {
	return fmt.Sprintf("[Xexus Package Validation] %s (%s)", e.Message, e.Code)
}

type XexusModifierConflictError struct {
	XexusValidationError
}

func ValidateMatrixRequest(intent string, modifiers map[string]any, roles ...string) error {
	role := "both"
	if len(roles) > 0 && roles[0] != "" {
		role = roles[0]
	}

	if strings.TrimSpace(intent) == "" {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "MISSING_INTENT",
				Message: "Matrix Intent is required and cannot be empty.",
			},
		}
	}

	cleanIntent := strings.ToLower(strings.TrimSpace(intent))
	cleanIntent = strings.TrimPrefix(cleanIntent, "xexus://")
	cleanIntent = strings.TrimSuffix(cleanIntent, ":")

	if !universalIntentsMap[cleanIntent] {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "UNKNOWN_INTENT",
				Message: fmt.Sprintf("Unknown matrix intent '%s'. Expected one of the 22 Universal Matrix Intents.", intent),
			},
		}
	}

	if modifiers == nil {
		return nil
	}

	hasAlert := toBool(getVal(modifiers, "alert", "@alert"))
	hasWake := toBool(getVal(modifiers, "wake", "@wake"))
	hasLatest := toBool(getVal(modifiers, "latest", "@latest"))
	hasQueue := toBool(getVal(modifiers, "queue", "@queue"))
	hasDefer := toBool(getVal(modifiers, "defer", "@defer"))
	hasPaginate := toBool(getVal(modifiers, "paginate", "@paginate"))
	hasProjection := toBool(getVal(modifiers, "projection", "@projection", "->"))
	hasTrx := toBool(getVal(modifiers, "trx", "@trx"))
	hasSync := toBool(getVal(modifiers, "sync", "@sync"))
	hasRetry := toBool(getVal(modifiers, "retry", "@retry"))
	hasCache := toBool(getVal(modifiers, "cache", "@cache"))

	limitRaw := getVal(modifiers, "limit", "@limit")
	offsetRaw := getVal(modifiers, "offset", "@offset")

	if limitRaw != nil {
		hasPaginate = true
	}

	// Role scope checks
	if role == "worker" {
		if hasLatest {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "SCOPE_VIOLATION_WORKER",
					Message: "Modifier @latest is scoped to 'edge' only and cannot be configured on backend workers.",
				},
			}
		}
		if hasQueue {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "SCOPE_VIOLATION_WORKER",
					Message: "Modifier @queue is scoped to 'edge' only and cannot be configured on backend workers.",
				},
			}
		}
		if hasRetry {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "SCOPE_VIOLATION_WORKER",
					Message: "Modifier @retry is scoped to 'edge' only and cannot be configured on backend workers.",
				},
			}
		}
		if hasCache {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "SCOPE_VIOLATION_WORKER",
					Message: "Modifier @cache is scoped to 'edge' only and cannot be configured on backend workers.",
				},
			}
		}
	}

	// 2. Mutually Exclusive Modifier Pairs
	if hasAlert && hasWake {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "CONFLICT_ALERT_WAKE",
				Message: "Conflicting modifiers: cannot specify both @alert and @wake on the same request.",
			},
		}
	}

	if hasLatest && hasQueue {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "CONFLICT_LATEST_QUEUE",
				Message: "Conflicting modifiers: cannot specify both @latest and @queue on the same request.",
			},
		}
	}

	if hasDefer && (hasPaginate || hasProjection) {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "CONFLICT_DEFER_SYNC_PAYLOAD",
				Message: "Conflicting modifiers: cannot combine asynchronous @defer with synchronous payload modifiers (@paginate, @projection, @limit, @offset).",
			},
		}
	}

	// 3. Intent vs Modifier Incompatibilities
	isReadOnly := readOnlyIntentsMap[cleanIntent]
	if hasTrx && isReadOnly {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "INCOMPATIBLE_TRX_READONLY",
				Message: fmt.Sprintf("Incompatible modifier: @trx atomic transaction cannot be combined with read-only intent '%s'.", intent),
			},
		}
	}

	if hasSync && isReadOnly {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "INCOMPATIBLE_SYNC_READONLY",
				Message: fmt.Sprintf("Incompatible modifier: @sync reactive pulse cannot be combined with read-only intent '%s'.", intent),
			},
		}
	}

	// 4. Boundary Validations
	if limitRaw != nil {
		lim, ok := toInt(limitRaw)
		if !ok || lim <= 0 || lim > 10000 {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "INVALID_LIMIT",
					Message: fmt.Sprintf("Invalid modifier parameter: @limit must be a positive integer between 1 and 10000 (received '%v').", limitRaw),
				},
			}
		}
	}

	if offsetRaw != nil {
		off, ok := toInt(offsetRaw)
		if !ok || off < 0 {
			return &XexusModifierConflictError{
				XexusValidationError: XexusValidationError{
					Code:    "INVALID_OFFSET",
					Message: fmt.Sprintf("Invalid modifier parameter: @offset must be a non-negative integer (received '%v').", offsetRaw),
				},
			}
		}
	}

	return nil
}

func getVal(m map[string]any, keys ...string) any {
	for _, k := range keys {
		if v, ok := m[k]; ok && v != nil && v != "" {
			return v
		}
	}
	return nil
}

func toBool(v any) bool {
	if v == nil {
		return false
	}
	switch val := v.(type) {
	case bool:
		return val
	case string:
		s := strings.ToLower(val)
		return s == "true" || s == "1" || len(s) > 0
	case int, int64, float64:
		return val != 0
	default:
		return true
	}
}

func toInt(v any) (int, bool) {
	if v == nil {
		return 0, false
	}
	switch val := v.(type) {
	case int:
		return val, true
	case int64:
		return int(val), true
	case float64:
		return int(val), true
	case string:
		i, err := strconv.Atoi(val)
		return i, err == nil
	default:
		return 0, false
	}
}
