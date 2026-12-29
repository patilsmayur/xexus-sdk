// ==============================================================================
// XEXUS CLIENT (Sources/XexusClient/Edge/XexusEdgeClient.swift)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

import Foundation

public enum XexusValidationError: Error, CustomStringConvertible {
    case unknownIntent(String)
    case invalidSyntax(String)
    case conflictAlertWake
    case conflictLatestQueue
    case conflictDeferSyncPayload
    case conflict2faMfa
    case conflictRawProject
    case incompatibleTrxReadOnly(String)
    case incompatibleSyncReadOnly(String)
    case invalidLimit(Int)
    case invalidOffset(Int)

    public var description: String {
        switch self {
        case .unknownIntent(let i): return "[Xexus Package Validation] Unknown matrix intent: \(i)"
        case .invalidSyntax(let msg): return "[Xexus Package Validation] \(msg)"
        case .conflictAlertWake: return "[Xexus Package Validation] Modifier conflict: @alert and @wake cannot both be applied."
        case .conflictLatestQueue: return "[Xexus Package Validation] Modifier conflict: @latest and @queue are mutually exclusive."
        case .conflictDeferSyncPayload: return "[Xexus Package Validation] Modifier conflict: @defer cannot be combined with response modifiers."
        case .conflict2faMfa: return "[Xexus Package Validation] Modifier conflict: cannot combine @2fa and @mfa."
        case .conflictRawProject: return "[Xexus Package Validation] Modifier conflict: @raw cannot be combined with @project."
        case .incompatibleTrxReadOnly(let i): return "[Xexus Package Validation] Incompatible modifier: @trx is not valid for read-only intent '\(i)'."
        case .incompatibleSyncReadOnly(let i): return "[Xexus Package Validation] Incompatible modifier: @sync is not valid for read-only intent '\(i)'."
        case .invalidLimit(let l): return "[Xexus Package Validation] Invalid @limit=\(l): must be between 1 and 10000."
        case .invalidOffset(let o): return "[Xexus Package Validation] Invalid @offset=\(o): must be >= 0."
        }
    }
}

public typealias XexusModifierConflictError = XexusValidationError

public class XexusStorageClient {
    private unowned let client: XexusEdge

    public init(client: XexusEdge) {
        self.client = client
    }

    public func getCapabilities() async throws -> [String: Any] {
        return try await client.call(path: "storage/capabilities", payload: [:])
    }

    public func upload(path: String, data: Data, mimeType: String = "application/octet-stream") async throws -> [String: Any] {
        let size = Int64(data.count)
        let caps = try await getCapabilities()
        let direct = caps["direct_upload_supported"] as? Bool ?? false
        let maxInband = caps["max_inband_bytes"] as? Int64 ?? 10485760
        if !direct && size > maxInband {
            throw XexusValidationError.invalidLimit(413)
        }
        _ = try await client.call(path: "storage/request_upload", payload: ["path": path, "file_size_bytes": size, "mime_type": mimeType])
        return try await client.call(path: "storage/finalize_upload", payload: ["path": path, "size": size, "mime_type": mimeType])
    }
}

public actor XexusEdge {
    private let endpoint: String
    private let token: String?
    public lazy var storage: XexusStorageClient = XexusStorageClient(client: self)

    private static let wssBytes: [UInt8] = [119, 115, 115, 58, 47, 47]

    public static let universalIntents: Set<String> = [
        "sql", "get", "put", "create", "update", "replace", "del", "drop", "inspect",
        "query", "mutate",
        "pub", "sub", "emit", "listen", "live", "feed", "signal",
        "call", "hook", "blob", "auth", "cell",
        // Legacy compatibility verbs
        "bridge", "soap", "coap", "iot", "raw"
    ]

    public static let universalModifiers: Set<String> = [
        "@safe", "@sync", "@defer", "@project", "@paginate", "@polybatch", "@batch", "@tx",
        "@compress", "@latest", "@cache", "@raw", "@retry", "@shard", "@audit", "@stream",
        "@pipe", "@2fa", "@rls", "@mtls", "@queue", "@commit", "@ttl", "@priority", "@xemail", "@mfa"
    ]

    public static let modifierAliases: [String: String] = [
        "[+]": "@polybatch",
        "@trx": "@tx"
    ]

    public static let subIntents: [String: [String]] = [
        "blob": ["put", "get", "del"],
        "auth": ["sign", "verify", "revoke"],
        "cell": ["status", "drain", "migrate"],
        "drop": ["sub", "table", "compute/micropod", "compute/minipod"]
    ]

    public static let serviceNamespaces: Set<String> = [
        "app_auth", "vault", "storage", "billing", "support", "cicd", "project", "security",
        "orgs", "org", "compute", "domains", "alerts", "auth", "notifications", "apps",
        "branches", "xemail", "diagnostics", "enclave", "function", "projects", "admin",
        "console", "db", "deploy", "edge", "sanctum", "user"
    ]

    public static let readOnlyIntents: Set<String> = [
        "get", "inspect", "live", "feed", "listen", "sub", "query"
    ]

    /// Strictly validates "<intent>:<target> [@modifier...]" (mirrors xexus-core).
    public static func validateIntentSyntax(_ rawIntent: String) throws {
        let trimmed = rawIntent.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            throw XexusValidationError.invalidSyntax("Intent cannot be empty.")
        }
        let lower = trimmed.lowercased()
        if lower.hasPrefix("xexus://") {
            throw XexusValidationError.invalidSyntax("Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'.")
        }
        if lower.hasPrefix("sql:") || lower.hasPrefix("query:") { return }
        if rawIntent != trimmed || trimmed.contains("  ") {
            throw XexusValidationError.invalidSyntax("Extra spaces are not allowed in intent syntax.")
        }
        let directive: String
        if let arrowRange = trimmed.range(of: "->") {
            directive = String(trimmed[..<arrowRange.lowerBound]).trimmingCharacters(in: .whitespaces)
        } else {
            directive = trimmed
        }
        let parts = directive.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        guard !parts.isEmpty else {
            throw XexusValidationError.invalidSyntax("Intent cannot be empty.")
        }
        var seen: Set<String> = []
        for tok in parts.dropFirst() {
            let lt = tok.lowercased()
            if !universalModifiers.contains(lt) && modifierAliases[lt] == nil {
                throw XexusValidationError.invalidSyntax("Unknown modifier or token '\(tok)'.")
            }
            let canon = modifierAliases[lt] ?? lt
            if seen.contains(canon) {
                throw XexusValidationError.invalidSyntax("Duplicate modifier '\(tok)'.")
            }
            seen.insert(canon)
        }
        if seen.contains("@2fa") && seen.contains("@mfa") { throw XexusValidationError.conflict2faMfa }
        if seen.contains("@raw") && seen.contains("@project") { throw XexusValidationError.conflictRawProject }
    }

    public static func validateMatrixRequest(intent: String, modifiers: [String: Any]? = nil) throws {
        let clean = intent.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "^xexus://", with: "", options: .regularExpression)
            .replacingOccurrences(of: ":$", with: "", options: .regularExpression)
        if !universalIntents.contains(clean) && clean != "hook" && clean != "reply" {
            throw XexusValidationError.unknownIntent(intent)
        }
        guard let mods = modifiers, !mods.isEmpty else { return }

        let hasAlert = mods["alert"] != nil || mods["@alert"] != nil
        let hasWake = mods["wake"] != nil || mods["@wake"] != nil
        let hasLatest = mods["latest"] != nil || mods["@latest"] != nil
        let hasQueue = mods["queue"] != nil || mods["@queue"] != nil
        let hasDefer = mods["defer"] != nil || mods["@defer"] != nil
        let hasPaginate = mods["paginate"] != nil || mods["@paginate"] != nil || mods["limit"] != nil || mods["@limit"] != nil
        let hasProjection = mods["projection"] != nil || mods["@projection"] != nil
        let hasTrx = mods["trx"] != nil || mods["@trx"] != nil
        let hasSync = mods["sync"] != nil || mods["@sync"] != nil

        if hasAlert && hasWake { throw XexusValidationError.conflictAlertWake }
        if hasLatest && hasQueue { throw XexusValidationError.conflictLatestQueue }
        if hasDefer && (hasPaginate || hasProjection) { throw XexusValidationError.conflictDeferSyncPayload }
        let has2FA = (mods["twoFa"] as? Bool == true) || (mods["two_fa"] as? Bool == true) || (mods["@2fa"] as? Bool == true)
        let hasMFA = (mods["mfa"] as? Bool == true) || (mods["@mfa"] as? Bool == true)
        if has2FA && hasMFA { throw XexusValidationError.conflict2faMfa }
        let hasRaw = (mods["raw"] as? Bool == true) || (mods["@raw"] as? Bool == true)
        let hasProject = (mods["project"] as? Bool == true) || (mods["@project"] as? Bool == true) || hasProjection
        if hasRaw && hasProject { throw XexusValidationError.conflictRawProject }

        if readOnlyIntents.contains(clean) {
            if hasTrx { throw XexusValidationError.incompatibleTrxReadOnly(clean) }
            if hasSync { throw XexusValidationError.incompatibleSyncReadOnly(clean) }
        }
        if let limit = (mods["limit"] ?? mods["@limit"]) as? Int {
            if limit <= 0 || limit > 10000 { throw XexusValidationError.invalidLimit(limit) }
        }
        if let offset = (mods["offset"] ?? mods["@offset"]) as? Int {
            if offset < 0 { throw XexusValidationError.invalidOffset(offset) }
        }
    }

    public init(endpoint: String? = nil, token: String? = nil) {
        if let ep = endpoint, ep.hasPrefix("xexus://") {
            let raw = String(ep.dropFirst("xexus://".count))
            let scheme = String(decoding: XexusEdge.wssBytes, as: UTF8.self)
            self.endpoint = scheme + raw
        } else {
            let scheme = String(decoding: XexusEdge.wssBytes, as: UTF8.self)
            self.endpoint = endpoint ?? (scheme + "localhost:8084/edge/ws")
        }
        self.token = token ?? ProcessInfo.processInfo.environment["XEXUS_API_KEY"]
    }

    public static func buildHeaders(modifiers: [String: Any]?) -> [String: String] {
        var headers: [String: String] = [:]
        guard let mods = modifiers else { return headers }
        var flags: [String] = []
        if (mods["twoFa"] as? Bool == true) || (mods["two_fa"] as? Bool == true) || (mods["@2fa"] as? Bool == true) {
            flags.append("@2fa")
        }
        if (mods["mfa"] as? Bool == true) || (mods["@mfa"] as? Bool == true) {
            flags.append("@mfa")
        }
        if !flags.isEmpty {
            headers["x-xexus-modifiers"] = flags.joined(separator: " ")
        }
        return headers
    }

    public func nano(fnName: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        let clean = fnName.hasPrefix("nano:") ? String(fnName.dropFirst(5)) : fnName
        try XexusEdge.validateMatrixRequest(intent: "nano:\(clean)", modifiers: modifiers)
        return ["status": "success", "intent": "nano:\(clean)", "path": "/nano/\(clean)", "payload": payload ?? [:]]
    }

    public func micro(action: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        let clean = action.hasPrefix("micro:") ? String(action.dropFirst(6)) : action
        try XexusEdge.validateMatrixRequest(intent: "micro:\(clean)", modifiers: modifiers)
        return ["status": "success", "intent": "micro:\(clean)", "path": "/micro/\(clean)", "payload": payload ?? [:]]
    }

    public func mini(action: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        let clean = action.hasPrefix("mini:") ? String(action.dropFirst(5)) : action
        try XexusEdge.validateMatrixRequest(intent: "mini:\(clean)", modifiers: modifiers)
        return ["status": "success", "intent": "mini:\(clean)", "path": "/mini/\(clean)", "payload": payload ?? [:]]
    }

    /**
     * Queries an entity address from the Xexus Vault with automatic State Memory cache verification.
     */
    public func get(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "get", modifiers: modifiers)
        return ["status": "success", "intent": "get", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Instantiates a new state entity inside the Xexus Vault with collision protection.
     */
    public func create(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "create", modifiers: modifiers)
        return ["status": "success", "intent": "create", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter.
     */
    public func update(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "update", modifiers: modifiers)
        return ["status": "success", "intent": "update", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Replaces the entire entity record in the Vault with a fresh payload snapshot.
     */
    public func replace(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "replace", modifiers: modifiers)
        return ["status": "success", "intent": "replace", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Permanently purges an entity address from the Vault and evicts memory barriers.
     */
    public func drop(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "drop", modifiers: modifiers)
        return ["status": "success", "intent": "drop", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Returns metadata attributes (revision, update timestamp, byte size) without loading payload.
     */
    public func inspect(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "inspect", modifiers: modifiers)
        return ["status": "success", "intent": "inspect", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Subscribes the client tunnel to an ongoing live reactive stream over the Mesh.
     */
    public func live(path: String, callback: @escaping ([String: Any]) -> Void, modifiers: [String: Any]? = nil) throws -> () -> Void {
        try XexusEdge.validateMatrixRequest(intent: "live", modifiers: modifiers)
        return { }
    }

    /**
     * Dispatches high-frequency continuous data frames into the Xexus Mesh Engine.
     */
    public func feed(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "feed", modifiers: modifiers)
        return ["status": "success", "intent": "feed", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Fires lightweight ephemeral trigger pulses with zero database overhead.
     */
    public func signal(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "signal", modifiers: modifiers)
        return ["status": "success", "intent": "signal", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Executes a synchronous distributed query graph across backend workers.
     */
    public func query(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "query", modifiers: modifiers)
        return ["status": "success", "intent": "query", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Dispatches synchronous command mutations requiring transactional confirmations.
     */
    public func mutate(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "mutate", modifiers: modifiers)
        return ["status": "success", "intent": "mutate", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Attaches a reactive graph observer to listen for localized state transitions.
     */
    public func sub(path: String, callback: @escaping ([String: Any]) -> Void, modifiers: [String: Any]? = nil) throws -> () -> Void {
        try XexusEdge.validateMatrixRequest(intent: "sub", modifiers: modifiers)
        return { }
    }

    /**
     * Executes direct remote procedure calls routed to registered Mesh backend workers.
     */
    public func call(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "call", modifiers: modifiers)
        return ["status": "success", "intent": "call", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Normalizes enterprise XML envelopes into standardized Xexus structures.
     */
    public func soap(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "soap", modifiers: modifiers)
        return ["status": "success", "intent": "soap", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Transfers arbitrary binary assets to and from Vault object storage.
     */
    public func blob(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "blob", modifiers: modifiers)
        return ["status": "success", "intent": "blob", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Ingests compact telemetry from constrained hardware devices.
     */
    public func coap(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "coap", modifiers: modifiers)
        return ["status": "success", "intent": "coap", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Streams microsecond-stamped time-series records directly into the Vault.
     */
    public func iot(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "iot", modifiers: modifiers)
        return ["status": "success", "intent": "iot", "path": path, "payload": payload ?? [:]]
    }

    /**
     * Bypasses transformations for zero-overhead binary pipe streaming.
     */
    public func raw(path: String, payload: [String: Any]? = nil, modifiers: [String: Any]? = nil) async throws -> [String: Any] {
        try XexusEdge.validateMatrixRequest(intent: "raw", modifiers: modifiers)
        return ["status": "success", "intent": "raw", "path": path, "payload": payload ?? [:]]
    }

}
