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
	"sql", "get", "put", "create", "update", "replace", "del", "drop", "inspect",
	"query", "mutate",
	"pub", "sub", "emit", "listen", "live", "feed", "signal",
	"call", "hook", "blob", "auth", "cell",
	// Legacy compatibility verbs
	"bridge", "soap", "coap", "iot", "raw",
}

// UniversalModifiers lists all 26 canonical inline modifiers (synced with xexus-core).
var UniversalModifiers = []string{
	"@safe", "@sync", "@defer", "@project", "@paginate", "@polybatch", "@batch", "@tx",
	"@compress", "@latest", "@cache", "@raw", "@retry", "@shard", "@audit", "@stream",
	"@pipe", "@2fa", "@rls", "@mtls", "@queue", "@commit", "@ttl", "@priority", "@xemail", "@mfa",
}

var ModifierAliases = map[string]string{
	"[+]":  "@polybatch",
	"@trx": "@tx",
}

// SubIntents maps the 4 parent verbs that enforce fixed sub-intents.
var SubIntents = map[string][]string{
	"blob": {"put", "get", "del"},
	"auth": {"sign", "verify", "revoke"},
	"cell": {"status", "drain", "migrate"},
	"drop": {"sub", "table", "compute/micropod", "compute/minipod"},
}

// ServiceNamespaces lists all 29 live call:<namespace>/* namespaces (27 canonical + 2 aliases).
var ServiceNamespaces = []string{
	"app_auth", "vault", "storage", "billing", "support", "cicd", "project", "security",
	"orgs", "org", "compute", "domains", "alerts", "auth", "notifications", "apps",
	"branches", "xemail", "diagnostics", "enclave", "function", "projects", "admin",
	"console", "db", "deploy", "edge", "sanctum", "user",
}

var inlineModifierSet = func() map[string]bool {
	m := make(map[string]bool, len(UniversalModifiers)+len(ModifierAliases))
	for _, mod := range UniversalModifiers {
		m[mod] = true
	}
	for alias := range ModifierAliases {
		m[alias] = true
	}
	return m
}()

// ValidateIntentSyntax strictly validates "<intent>:<target> [@modifier...]" (mirrors xexus-core).
func ValidateIntentSyntax(rawIntent string) error {
	trimmed := strings.TrimSpace(rawIntent)
	if trimmed == "" {
		return &XexusValidationError{Code: "MISSING_INTENT", Message: "Intent cannot be empty."}
	}
	lowerTrimmed := strings.ToLower(trimmed)
	if strings.HasPrefix(lowerTrimmed, "xexus://") {
		return &XexusValidationError{Code: "INVALID_SYNTAX", Message: "Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'."}
	}
	if strings.HasPrefix(lowerTrimmed, "sql:") || strings.HasPrefix(lowerTrimmed, "query:") {
		return nil
	}
	if rawIntent != trimmed || strings.Contains(trimmed, "  ") {
		return &XexusValidationError{Code: "INVALID_SYNTAX", Message: "Extra spaces are not allowed in intent syntax."}
	}
	if arrowIdx := strings.Index(trimmed, "->"); arrowIdx >= 0 {
		trimmed = strings.TrimSpace(trimmed[:arrowIdx])
	}
	parts := strings.Fields(trimmed)
	if len(parts) == 0 {
		return &XexusValidationError{Code: "MISSING_INTENT", Message: "Intent cannot be empty."}
	}
	seenMods := map[string]bool{}
	for _, tok := range parts[1:] {
		lt := strings.ToLower(tok)
		if !inlineModifierSet[lt] {
			return &XexusValidationError{Code: "INVALID_SYNTAX", Message: fmt.Sprintf("Unknown modifier or token %q.", tok)}
		}
		canon := lt
		if alias, ok := ModifierAliases[lt]; ok {
			canon = alias
		}
		if seenMods[canon] {
			return &XexusValidationError{Code: "INVALID_SYNTAX", Message: fmt.Sprintf("Duplicate modifier %q.", tok)}
		}
		seenMods[canon] = true
	}
	if seenMods["@2fa"] && seenMods["@mfa"] {
		return &XexusModifierConflictError{XexusValidationError: XexusValidationError{
			Code:    "CONFLICT_2FA_MFA",
			Message: "Conflicting modifiers: cannot combine @2fa and @mfa.",
		}}
	}
	if seenMods["@raw"] && seenMods["@project"] {
		return &XexusModifierConflictError{XexusValidationError: XexusValidationError{
			Code:    "CONFLICT_RAW_PROJECT",
			Message: "Conflicting modifiers: @raw cannot be combined with @project.",
		}}
	}
	return nil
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

	if toBool(getVal(modifiers, "twoFa", "2fa", "@2fa")) && toBool(getVal(modifiers, "mfa", "@mfa")) {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "CONFLICT_2FA_MFA",
				Message: "Conflicting modifiers: cannot combine @2fa and @mfa.",
			},
		}
	}
	if toBool(getVal(modifiers, "raw", "@raw")) && (toBool(getVal(modifiers, "project", "@project")) || hasProjection) {
		return &XexusModifierConflictError{
			XexusValidationError: XexusValidationError{
				Code:    "CONFLICT_RAW_PROJECT",
				Message: "Conflicting modifiers: @raw cannot be combined with @project.",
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
