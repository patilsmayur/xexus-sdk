# ==============================================================================
# XEXUS PACKAGE-LEVEL MATRIX & MODIFIER VALIDATION (xexus/validation.py)
# System: Xexus Client SDK | Version: 2.0.0-Universal
# License: Proprietary & Strictly Confidential
# ==============================================================================

import re
from typing import Any, Dict, Optional, Set, Union

UNIVERSAL_INTENTS = (
    "sql", "get", "put", "create", "update", "replace", "drop", "del", "inspect",
    "query", "mutate",
    "pub", "sub", "emit", "listen", "live", "feed", "signal",
    "call", "hook", "blob", "auth", "cell",
    # Legacy compatibility verbs
    "bridge", "soap", "coap", "iot", "raw",
)

READ_ONLY_INTENTS: Set[str] = {
    "get", "inspect", "live", "feed", "listen", "sub", "query"
}

UNIVERSAL_MODIFIERS = (
    "@safe", "@sync", "@defer", "@project", "@paginate", "@polybatch", "@batch", "@tx",
    "@compress", "@latest", "@cache", "@raw", "@retry", "@shard", "@audit", "@stream",
    "@pipe", "@2fa", "@rls", "@mtls", "@queue", "@commit", "@ttl", "@priority", "@xemail", "@mfa",
)

MODIFIER_ALIASES: Dict[str, str] = {
    "[+]": "@polybatch",
    "@trx": "@tx",
}

_INLINE_MODIFIER_SET: Set[str] = set(UNIVERSAL_MODIFIERS) | set(MODIFIER_ALIASES.keys())

SUB_INTENTS: Dict[str, tuple] = {
    "blob": ("put", "get", "del"),
    "auth": ("sign", "verify", "revoke"),
    "cell": ("status", "drain", "migrate"),
    "drop": ("sub", "table", "compute/micropod", "compute/minipod"),
}

SERVICE_NAMESPACES = (
    "app_auth", "vault", "storage", "billing", "support", "cicd", "project", "security",
    "orgs", "org", "compute", "domains", "alerts", "auth", "notifications", "apps",
    "branches", "xemail", "diagnostics", "enclave", "function", "projects", "admin",
    "console", "db", "deploy", "edge", "sanctum", "user",
)


def validate_intent_syntax(raw_intent: str) -> None:
    """Strictly validates '<intent>:<target> [@modifier...]' (mirrors xexus-core)."""
    if not raw_intent or not raw_intent.strip():
        raise XexusValidationError("Intent cannot be empty.", "MISSING_INTENT")
    trimmed = raw_intent.strip()
    lower_trimmed = trimmed.lower()
    if lower_trimmed.startswith("xexus://"):
        raise XexusValidationError(
            "Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'.",
            "INVALID_SYNTAX",
        )
    if lower_trimmed.startswith("sql:") or lower_trimmed.startswith("query:"):
        return
    if raw_intent != trimmed or "  " in trimmed:
        raise XexusValidationError("Extra spaces are not allowed in intent syntax.", "INVALID_SYNTAX")
    if "->" in trimmed:
        trimmed = trimmed.split("->", 1)[0].strip()
    parts = trimmed.split()
    if not parts:
        raise XexusValidationError("Intent cannot be empty.", "MISSING_INTENT")
    seen: Set[str] = set()
    for tok in parts[1:]:
        lt = tok.lower()
        if lt not in _INLINE_MODIFIER_SET:
            raise XexusValidationError(f"Unknown modifier or token '{tok}'.", "INVALID_SYNTAX")
        canon = MODIFIER_ALIASES.get(lt, lt)
        if canon in seen:
            raise XexusValidationError(f"Duplicate modifier '{tok}'.", "INVALID_SYNTAX")
        seen.add(canon)
    if "@2fa" in seen and "@mfa" in seen:
        raise XexusModifierConflictError(
            "Conflicting modifiers: cannot combine @2fa and @mfa.",
            "CONFLICT_2FA_MFA",
        )
    if "@raw" in seen and "@project" in seen:
        raise XexusModifierConflictError(
            "Conflicting modifiers: @raw cannot be combined with @project.",
            "CONFLICT_RAW_PROJECT",
        )


VALIDATOR_MAP: Dict[str, Any] = {
    "intents": [
        {
            "name": "get",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "create",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "update",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "replace",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "drop",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "inspect",
            "category": "vault",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "live",
            "category": "realtime",
            "targetRole": "edge",
            "direction": "stream"
        },
        {
            "name": "feed",
            "category": "realtime",
            "targetRole": "both",
            "direction": "broadcast"
        },
        {
            "name": "signal",
            "category": "realtime",
            "targetRole": "both",
            "direction": "broadcast"
        },
        {
            "name": "query",
            "category": "rpc",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "mutate",
            "category": "rpc",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "sub",
            "category": "rpc",
            "targetRole": "both",
            "direction": "stream"
        },
        {
            "name": "call",
            "category": "rpc",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "emit",
            "category": "bus",
            "targetRole": "worker",
            "direction": "broadcast"
        },
        {
            "name": "listen",
            "category": "bus",
            "targetRole": "worker",
            "direction": "stream"
        },
        {
            "name": "bridge",
            "category": "bus",
            "targetRole": "worker",
            "direction": "request_reply"
        },
        {
            "name": "sql",
            "category": "specialized",
            "targetRole": "worker",
            "direction": "request_reply"
        },
        {
            "name": "soap",
            "category": "specialized",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "blob",
            "category": "specialized",
            "targetRole": "both",
            "direction": "request_reply"
        },
        {
            "name": "coap",
            "category": "specialized",
            "targetRole": "both",
            "direction": "broadcast"
        },
        {
            "name": "iot",
            "category": "specialized",
            "targetRole": "both",
            "direction": "broadcast"
        },
        {
            "name": "raw",
            "category": "specialized",
            "targetRole": "both",
            "direction": "request_reply"
        }
    ],
    "modifiers": [
        {
            "name": "@safe",
            "flag": "safe",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@sync",
            "flag": "sync",
            "scope": "both",
            "type": "boolean"
        },
        {
            "name": "@defer",
            "flag": "defer",
            "scope": "both",
            "type": "boolean"
        },
        {
            "name": "->",
            "flag": "projection",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@paginate",
            "flag": "paginate",
            "scope": "both",
            "type": "object"
        },
        {
            "name": "@latest",
            "flag": "latest",
            "scope": "edge",
            "type": "boolean"
        },
        {
            "name": "@queue",
            "flag": "queue",
            "scope": "edge",
            "type": "boolean"
        },
        {
            "name": "@retry",
            "flag": "retry",
            "scope": "edge",
            "type": "object"
        },
        {
            "name": "@cache",
            "flag": "cache",
            "scope": "edge",
            "type": "number"
        },
        {
            "name": "|",
            "flag": "pipe",
            "scope": "edge",
            "type": "boolean"
        },
        {
            "name": "[ + ]",
            "flag": "batch",
            "scope": "both",
            "type": "boolean"
        },
        {
            "name": "xexus.commit()",
            "flag": "commit",
            "scope": "edge",
            "type": "boolean"
        },
        {
            "name": "@alert",
            "flag": "alert",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@wake",
            "flag": "wake",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@trx",
            "flag": "trx",
            "scope": "both",
            "type": "boolean"
        },
        {
            "name": "@jitter",
            "flag": "jitter",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@migrate",
            "flag": "migrate",
            "scope": "both",
            "type": "string"
        },
        {
            "name": "@2fa",
            "flag": "twoFa",
            "scope": "both",
            "type": "boolean"
        }
    ],
    "readOnlyIntents": [
        "get",
        "inspect",
        "live",
        "feed",
        "listen",
        "sub",
        "query"
    ],
    "conflicts": [
        {
            "pair": [
                "@alert",
                "@wake"
            ],
            "code": "CONFLICT_ALERT_WAKE",
            "reason": "Cannot specify both @alert (visible banner) and @wake (silent background)."
        },
        {
            "pair": [
                "@latest",
                "@queue"
            ],
            "code": "CONFLICT_LATEST_QUEUE",
            "reason": "Cannot specify both @latest (drop-tail LIFO) and @queue (lossless FIFO queue)."
        },
        {
            "pair": [
                "@defer",
                "payload"
            ],
            "code": "CONFLICT_DEFER_SYNC_PAYLOAD",
            "reason": "Cannot combine asynchronous @defer with synchronous payload modifiers (@paginate, @projection, @limit, @offset)."
        }
    ],
    "incompatibilities": [
        {
            "modifier": "@trx",
            "condition": "readOnly",
            "code": "INCOMPATIBLE_TRX_READONLY",
            "reason": "@trx atomic dual-write transaction requires mutating intent."
        },
        {
            "modifier": "@sync",
            "condition": "readOnly",
            "code": "INCOMPATIBLE_SYNC_READONLY",
            "reason": "@sync reactive invalidation pulse requires mutating intent."
        }
    ],
    "boundaries": {
        "limit": {
            "min": 1,
            "max": 10000,
            "code": "INVALID_LIMIT"
        },
        "offset": {
            "min": 0,
            "code": "INVALID_OFFSET"
        }
    }
}


class XexusValidationError(ValueError):
    """Raised when an invalid Matrix Intent, conflicting modifier, or out-of-boundary parameter is supplied."""
    def __init__(self, message: str, code: str = "XEXUS_VALIDATION_ERROR"):
        super().__init__(f"[Xexus Package Validation] {message}")
        self.message = message
        self.code = code
        self.status = 400


class XexusModifierConflictError(XexusValidationError):
    """Raised when conflicting modifiers or role-scoped modifier violations occur on edge/worker requests."""
    def __init__(self, message: str, code: str = "MODIFIER_CONFLICT"):
        super().__init__(message, code)


def validate_matrix_request(
    intent: str, 
    modifiers: Optional[Union[Dict[str, Any], str]] = None,
    role: str = "both"
) -> None:
    """
    Validates any Matrix Intent and Modifier combination directly at the package level
    before dispatching over the tunnel or HTTP transport.
    Raises XexusModifierConflictError if any semantic rule or parameter boundary is violated.
    """
    if not intent or not isinstance(intent, str):
        raise XexusModifierConflictError("Matrix Intent is required and must be a string.", "MISSING_INTENT")

    clean_intent = intent.lower().strip()
    if clean_intent.startswith("xexus://"):
        clean_intent = clean_intent[len("xexus://"):]
    if clean_intent.endswith(":"):
        clean_intent = clean_intent[:-1]

    # 1. Intent Membership Check (22 Intents + internal mesh reply/hook)
    if clean_intent not in UNIVERSAL_INTENTS and clean_intent not in ("hook", "reply"):
        raise XexusModifierConflictError(
            f"Unknown matrix intent '{intent}'. Expected one of the 22 Universal Matrix Intents: {', '.join(UNIVERSAL_INTENTS)}.",
            "UNKNOWN_INTENT"
        )

    if not modifiers:
        return

    has_alert = False
    has_wake = False
    has_latest = False
    has_queue = False
    has_defer = False
    has_paginate = False
    has_projection = False
    has_trx = False
    has_sync = False
    has_retry = False
    has_cache = False
    limit_val: Optional[int] = None
    offset_val: Optional[int] = None

    if isinstance(modifiers, str):
        mod_str = modifiers
        has_alert = "@alert" in mod_str
        has_wake = "@wake" in mod_str
        has_latest = "@latest" in mod_str
        has_queue = "@queue" in mod_str
        has_defer = "@defer" in mod_str
        has_paginate = "@paginate" in mod_str or "@limit=" in mod_str
        has_projection = "@projection" in mod_str or "->" in mod_str
        has_trx = "@trx" in mod_str
        has_sync = "@sync" in mod_str
        has_retry = "@retry" in mod_str
        has_cache = "@cache" in mod_str

        l_match = re.search(r"@limit=(\d+)", mod_str)
        if l_match:
            limit_val = int(l_match.group(1))
        o_match = re.search(r"@offset=(\d+)", mod_str)
        if o_match:
            offset_val = int(o_match.group(1))
    elif isinstance(modifiers, dict):
        has_alert = bool(modifiers.get("alert") or modifiers.get("@alert"))
        has_wake = bool(modifiers.get("wake") or modifiers.get("@wake"))
        has_latest = bool(modifiers.get("latest") or modifiers.get("@latest"))
        has_queue = bool(modifiers.get("queue") or modifiers.get("@queue"))
        has_defer = bool(modifiers.get("defer") or modifiers.get("@defer"))
        has_paginate = bool(modifiers.get("paginate") or modifiers.get("@paginate") or "limit" in modifiers or "@limit" in modifiers)
        has_projection = bool(modifiers.get("projection") or modifiers.get("@projection") or "->" in modifiers)
        has_trx = bool(modifiers.get("trx") or modifiers.get("@trx"))
        has_sync = bool(modifiers.get("sync") or modifiers.get("@sync"))
        has_retry = bool(modifiers.get("retry") or modifiers.get("@retry"))
        has_cache = bool((modifiers.get("cache") is not None and modifiers.get("cache") != 0) or (modifiers.get("@cache") is not None and modifiers.get("@cache") != 0))

        for l_key in ("limit", "@limit"):
            if l_key in modifiers and modifiers[l_key] is not None and modifiers[l_key] != "":
                try:
                    limit_val = int(modifiers[l_key])
                except (ValueError, TypeError):
                    raise XexusModifierConflictError(
                        f"Invalid modifier parameter: @limit must be an integer (received '{modifiers[l_key]}').",
                        "INVALID_LIMIT"
                    )

        for o_key in ("offset", "@offset"):
            if o_key in modifiers and modifiers[o_key] is not None and modifiers[o_key] != "":
                try:
                    offset_val = int(modifiers[o_key])
                except (ValueError, TypeError):
                    raise XexusModifierConflictError(
                        f"Invalid modifier parameter: @offset must be an integer (received '{modifiers[o_key]}').",
                        "INVALID_OFFSET"
                    )

    # Role Scope Enforcements from modifiers.json
    if role == "worker":
        if has_latest:
            raise XexusModifierConflictError("Modifier @latest is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
        if has_queue:
            raise XexusModifierConflictError("Modifier @queue is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
        if has_retry:
            raise XexusModifierConflictError("Modifier @retry is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
        if has_cache:
            raise XexusModifierConflictError("Modifier @cache is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")

    # 2. Mutually Exclusive Modifier Pairs
    if has_alert and has_wake:
        raise XexusModifierConflictError(
            "Conflicting modifiers: cannot specify both @alert (visible banner) and @wake (silent background) on the same request.",
            "CONFLICT_ALERT_WAKE"
        )

    if has_latest and has_queue:
        raise XexusModifierConflictError(
            "Conflicting modifiers: cannot specify both @latest (drop-tail LIFO) and @queue (lossless FIFO queue) on the same request.",
            "CONFLICT_LATEST_QUEUE"
        )

    if has_defer and (has_paginate or has_projection):
        raise XexusModifierConflictError(
            "Conflicting modifiers: cannot combine asynchronous @defer with synchronous payload modifiers (@paginate, @projection, @limit, @offset).",
            "CONFLICT_DEFER_SYNC_PAYLOAD"
        )

    if modifiers:
        if bool(modifiers.get("twoFa") or modifiers.get("@2fa")) and bool(modifiers.get("mfa") or modifiers.get("@mfa")):
            raise XexusModifierConflictError(
                "Conflicting modifiers: cannot combine @2fa and @mfa.",
                "CONFLICT_2FA_MFA"
            )
        if bool(modifiers.get("raw") or modifiers.get("@raw")) and (bool(modifiers.get("project") or modifiers.get("@project")) or has_projection):
            raise XexusModifierConflictError(
                "Conflicting modifiers: @raw cannot be combined with @project.",
                "CONFLICT_RAW_PROJECT"
            )

    # 3. Intent vs Modifier Incompatibilities
    is_read_only = clean_intent in READ_ONLY_INTENTS
    if has_trx and is_read_only:
        raise XexusModifierConflictError(
            f"Incompatible modifier: @trx atomic dual-write transaction requires a mutating intent (create, update, replace, drop, mutate), cannot be combined with read-only intent '{intent}'.",
            "INCOMPATIBLE_TRX_READONLY"
        )

    if has_sync and is_read_only:
        raise XexusModifierConflictError(
            f"Incompatible modifier: @sync reactive invalidation pulse requires a state-mutating intent, cannot be combined with read-only intent '{intent}'.",
            "INCOMPATIBLE_SYNC_READONLY"
        )

    # 4. Boundary & Parameter Validations
    if limit_val is not None:
        if limit_val <= 0 or limit_val > 10000:
            raise XexusModifierConflictError(
                f"Invalid modifier parameter: @limit must be a positive integer between 1 and 10000 (received '{limit_val}').",
                "INVALID_LIMIT"
            )

    if offset_val is not None:
        if offset_val < 0:
            raise XexusModifierConflictError(
                f"Invalid modifier parameter: @offset must be a non-negative integer (received '{offset_val}').",
                "INVALID_OFFSET"
            )
