// ==============================================================================
// XEXUS PACKAGE-LEVEL MATRIX & MODIFIER VALIDATION (src/validation.ts)
// System: Xexus Client SDK | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import { XexusModifiers } from './types';

export const UNIVERSAL_INTENTS = [
  'sql', 'get', 'put', 'create', 'update', 'replace', 'del', 'drop', 'inspect',
  'query', 'mutate',
  'pub', 'sub', 'emit', 'listen', 'live', 'feed', 'signal',
  'call', 'hook', 'blob', 'auth', 'cell',
  // Legacy compatibility verbs
  'bridge', 'soap', 'coap', 'iot', 'raw'
] as const;

export type UniversalIntent = typeof UNIVERSAL_INTENTS[number];

export const READ_ONLY_INTENTS = new Set<string>([
  'get', 'inspect', 'live', 'feed', 'listen', 'sub', 'query'
]);

export const UNIVERSAL_MODIFIERS = [
  '@safe', '@sync', '@defer', '@project', '@paginate', '@polybatch', '@batch', '@tx',
  '@compress', '@latest', '@cache', '@raw', '@retry', '@shard', '@audit', '@stream',
  '@pipe', '@2fa', '@rls', '@mtls', '@queue', '@commit', '@ttl', '@priority', '@xemail', '@mfa'
] as const;

export const MODIFIER_ALIASES: Record<string, string> = {
  '[+]': '@polybatch',
  '@trx': '@tx',
};

const INLINE_MODIFIER_SET = new Set<string>([
  ...UNIVERSAL_MODIFIERS,
  ...Object.keys(MODIFIER_ALIASES),
]);

export const SUB_INTENTS: Record<string, readonly string[]> = {
  blob: ['put', 'get', 'del'],
  auth: ['sign', 'verify', 'revoke'],
  cell: ['status', 'drain', 'migrate'],
  drop: ['sub', 'table', 'compute/micropod', 'compute/minipod'],
};

export const SERVICE_NAMESPACES = [
  'app_auth', 'vault', 'storage', 'billing', 'support', 'cicd', 'project', 'security',
  'orgs', 'org', 'compute', 'domains', 'alerts', 'auth', 'notifications', 'apps',
  'branches', 'xemail', 'diagnostics', 'enclave', 'function', 'projects', 'admin',
  'console', 'db', 'deploy', 'edge', 'sanctum', 'user'
] as const;

/**
 * Strictly validates the single Xexus intent directive syntax (mirrors xexus-core ValidateIntentSyntax):
 *   "<intent>:<target> [@modifier...]"
 */
export function validateIntentSyntax(rawIntent: string): void {
  if (!rawIntent || !rawIntent.trim()) {
    throw new XexusValidationError('Intent cannot be empty.', 'MISSING_INTENT');
  }
  const trimmed = rawIntent.trim();
  const lowerTrimmed = trimmed.toLowerCase();
  if (lowerTrimmed.startsWith('xexus://')) {
    throw new XexusValidationError(
      "Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'.",
      'INVALID_SYNTAX'
    );
  }
  if (lowerTrimmed.startsWith('sql:') || lowerTrimmed.startsWith('query:')) {
    return;
  }
  if (rawIntent !== trimmed || trimmed.includes('  ')) {
    throw new XexusValidationError('Extra spaces are not allowed in intent syntax.', 'INVALID_SYNTAX');
  }
  const arrowIdx = trimmed.indexOf('->');
  const directive = arrowIdx >= 0 ? trimmed.slice(0, arrowIdx).trim() : trimmed;
  const parts = directive.split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    throw new XexusValidationError('Intent cannot be empty.', 'MISSING_INTENT');
  }
  const seenMods = new Set<string>();
  for (const tok of parts.slice(1)) {
    const lt = tok.toLowerCase();
    if (!INLINE_MODIFIER_SET.has(lt)) {
      throw new XexusValidationError(`Unknown modifier or token "${tok}".`, 'INVALID_SYNTAX');
    }
    const canon = MODIFIER_ALIASES[lt] || lt;
    if (seenMods.has(canon)) {
      throw new XexusValidationError(`Duplicate modifier "${tok}".`, 'INVALID_SYNTAX');
    }
    seenMods.add(canon);
  }
  if (seenMods.has('@2fa') && seenMods.has('@mfa')) {
    throw new XexusModifierConflictError(
      'Conflicting modifiers: cannot combine @2fa and @mfa — use @mfa for strict mandatory MFA or @2fa for optional step-up.',
      'CONFLICT_2FA_MFA'
    );
  }
  if (seenMods.has('@raw') && seenMods.has('@project')) {
    throw new XexusModifierConflictError(
      'Conflicting modifiers: @raw binary bypass cannot be combined with @project field projection.',
      'CONFLICT_RAW_PROJECT'
    );
  }
}

export class XexusValidationError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(message: string, code: string = 'XEXUS_VALIDATION_ERROR') {
    super("[Xexus Package Validation] " + message);
    this.name = 'XexusValidationError';
    this.code = code;
    this.status = 400;
    Object.setPrototypeOf(this, XexusValidationError.prototype);
  }
}

export class XexusModifierConflictError extends XexusValidationError {
  constructor(message: string, code: string = 'MODIFIER_CONFLICT') {
    super(message, code);
    this.name = 'XexusModifierConflictError';
    Object.setPrototypeOf(this, XexusModifierConflictError.prototype);
  }
}

export const VALIDATOR_MAP = {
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
};

export function validateMatrixRequest(
  intent: string, 
  modifiers?: XexusModifiers | string,
  role: 'edge' | 'worker' | 'both' = 'both'
): void {
  if (!intent || typeof intent !== 'string') {
    throw new XexusModifierConflictError("Matrix Intent is required and must be a string.", "MISSING_INTENT");
  }

  const cleanIntent = intent.toLowerCase().trim().replace(/^xexus:\/\//, '').replace(/:$/, '');

  // 1. Matrix Intent Membership Validation (22 Intents)
  if (!UNIVERSAL_INTENTS.includes(cleanIntent as any) && cleanIntent !== 'hook' && cleanIntent !== 'reply') {
    throw new XexusModifierConflictError(
      "Unknown matrix intent '" + intent + "'. Expected one of the 22 Universal Matrix Intents: " + UNIVERSAL_INTENTS.join(', ') + ".",
      "UNKNOWN_INTENT"
    );
  }

  if (!modifiers) return;

  // Normalize modifiers into inspection flags
  let hasAlert = false;
  let hasWake = false;
  let hasLatest = false;
  let hasQueue = false;
  let hasDefer = false;
  let hasPaginate = false;
  let hasProjection = false;
  let hasTrx = false;
  let hasSync = false;
  let hasRetry = false;
  let hasCache = false;
  let limitVal: number | undefined;
  let offsetVal: number | undefined;

  if (typeof modifiers === 'string') {
    const modStr = modifiers;
    hasAlert = modStr.includes('@alert');
    hasWake = modStr.includes('@wake');
    hasLatest = modStr.includes('@latest');
    hasQueue = modStr.includes('@queue');
    hasDefer = modStr.includes('@defer');
    hasPaginate = modStr.includes('@paginate') || modStr.includes('@limit=');
    hasProjection = modStr.includes('@projection') || modStr.includes('->');
    hasTrx = modStr.includes('@trx');
    hasSync = modStr.includes('@sync');
    hasRetry = modStr.includes('@retry');
    hasCache = modStr.includes('@cache');

    const lMatch = modStr.match(/@limit=(d+)/);
    if (lMatch) limitVal = parseInt(lMatch[1], 10);
    const oMatch = modStr.match(/@offset=(d+)/);
    if (oMatch) offsetVal = parseInt(oMatch[1], 10);
  } else {
    hasAlert = Boolean(modifiers.alert || modifiers['@alert']);
    hasWake = Boolean(modifiers.wake || modifiers['@wake']);
    hasLatest = Boolean(modifiers.latest || modifiers['@latest']);
    hasQueue = Boolean(modifiers.queue || modifiers['@queue']);
    hasDefer = Boolean(modifiers.defer || modifiers['@defer']);
    hasPaginate = Boolean(modifiers.paginate || modifiers['@paginate'] || modifiers.limit !== undefined || modifiers['@limit'] !== undefined);
    hasProjection = Boolean(modifiers.projection || modifiers['@projection'] || modifiers['->']);
    hasTrx = Boolean(modifiers.trx || modifiers['@trx']);
    hasSync = Boolean(modifiers.sync || modifiers['@sync']);
    hasRetry = Boolean(modifiers.retry || modifiers['@retry']);
    hasCache = Boolean((modifiers.cache !== undefined && modifiers.cache !== 0) || (modifiers['@cache'] !== undefined && modifiers['@cache'] !== 0));

    if (modifiers.limit !== undefined && modifiers.limit !== null && String(modifiers.limit) !== '') {
      limitVal = Number(modifiers.limit);
    } else if (modifiers['@limit'] !== undefined && modifiers['@limit'] !== null && String(modifiers['@limit']) !== '') {
      limitVal = Number(modifiers['@limit']);
    }

    if (modifiers.offset !== undefined && modifiers.offset !== null && String(modifiers.offset) !== '') {
      offsetVal = Number(modifiers.offset);
    } else if (modifiers['@offset'] !== undefined && modifiers['@offset'] !== null && String(modifiers['@offset']) !== '') {
      offsetVal = Number(modifiers['@offset']);
    }
  }

  // Role Scope Enforcements from modifiers.json
  if (role === 'worker') {
    if (hasLatest) {
      throw new XexusModifierConflictError("Modifier @latest is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
    }
    if (hasQueue) {
      throw new XexusModifierConflictError("Modifier @queue is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
    }
    if (hasRetry) {
      throw new XexusModifierConflictError("Modifier @retry is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
    }
    if (hasCache) {
      throw new XexusModifierConflictError("Modifier @cache is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
    }
  }

  // 2. Mutually Exclusive Modifier Pairs
  if (hasAlert && hasWake) {
    throw new XexusModifierConflictError(
      "Conflicting modifiers: cannot specify both @alert (visible banner) and @wake (silent background) on the same request.",
      "CONFLICT_ALERT_WAKE"
    );
  }

  if (hasLatest && hasQueue) {
    throw new XexusModifierConflictError(
      "Conflicting modifiers: cannot specify both @latest (drop-tail LIFO) and @queue (lossless FIFO queue) on the same request.",
      "CONFLICT_LATEST_QUEUE"
    );
  }

  if (hasDefer && (hasPaginate || hasProjection)) {
    throw new XexusModifierConflictError(
      "Conflicting modifiers: cannot combine asynchronous @defer with synchronous payload modifiers (@paginate, @projection, @limit, @offset).",
      "CONFLICT_DEFER_SYNC_PAYLOAD"
    );
  }

  if (modifiers && typeof modifiers === 'object') {
    const has2FA = Boolean(modifiers.twoFa || modifiers['@2fa']);
    const hasMFA = Boolean(modifiers.mfa || modifiers['@mfa']);
    if (has2FA && hasMFA) {
      throw new XexusModifierConflictError(
        "Conflicting modifiers: cannot combine @2fa and @mfa — use @mfa for strict mandatory MFA or @2fa for optional step-up.",
        "CONFLICT_2FA_MFA"
      );
    }
    const hasRaw = Boolean(modifiers.raw || modifiers['@raw']);
    const hasProject = Boolean(modifiers.project || modifiers['@project'] || hasProjection);
    if (hasRaw && hasProject) {
      throw new XexusModifierConflictError(
        "Conflicting modifiers: @raw binary bypass cannot be combined with @project field projection.",
        "CONFLICT_RAW_PROJECT"
      );
    }
  }

  // 3. Intent vs Modifier Incompatibilities
  const isReadOnly = READ_ONLY_INTENTS.has(cleanIntent);
  if (hasTrx && isReadOnly) {
    throw new XexusModifierConflictError(
      "Incompatible modifier: @trx atomic dual-write transaction requires a mutating intent (create, update, replace, drop, mutate), cannot be combined with read-only intent '" + intent + "'.",
      "INCOMPATIBLE_TRX_READONLY"
    );
  }

  if (hasSync && isReadOnly) {
    throw new XexusModifierConflictError(
      "Incompatible modifier: @sync reactive invalidation pulse requires a state-mutating intent, cannot be combined with read-only intent '" + intent + "'.",
      "INCOMPATIBLE_SYNC_READONLY"
    );
  }

  // 4. Boundary & Parameter Validations
  if (limitVal !== undefined) {
    if (isNaN(limitVal) || limitVal <= 0 || limitVal > 10000 || !Number.isInteger(limitVal)) {
      throw new XexusModifierConflictError(
        "Invalid modifier parameter: @limit must be a positive integer between 1 and 10000 (received '" + limitVal + "').",
        "INVALID_LIMIT"
      );
    }
  }

  if (offsetVal !== undefined) {
    if (isNaN(offsetVal) || offsetVal < 0 || !Number.isInteger(offsetVal)) {
      throw new XexusModifierConflictError(
        "Invalid modifier parameter: @offset must be a non-negative integer (received '" + offsetVal + "').",
        "INVALID_OFFSET"
      );
    }
  }
}
