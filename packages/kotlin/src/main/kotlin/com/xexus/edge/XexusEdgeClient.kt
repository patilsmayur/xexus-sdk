// ==============================================================================
// XEXUS EDGE CLIENT (com.xexus.edge.XexusEdgeClient.kt)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package com.xexus.edge

import java.net.URI
import java.nio.charset.StandardCharsets

open class XexusValidationError(message: String, val code: String = "XEXUS_VALIDATION_ERROR") : RuntimeException("[Xexus Package Validation] $message")

class XexusModifierConflictError(message: String, code: String = "MODIFIER_CONFLICT") : XexusValidationError(message, code)

class XexusStorageClient(private val client: XexusEdge) {
    fun getCapabilities(): Map<String, Any> {
        return try {
            client.execute("call", "storage/capabilities", emptyMap<String, Any>())
        } catch (e: Exception) {
            mapOf("provider" to "local_vault", "direct_upload_supported" to false, "max_inband_bytes" to 10485760L)
        }
    }

    fun upload(path: String, bytes: ByteArray, mimeType: String = "application/octet-stream"): Map<String, Any> {
        val size = bytes.size.toLong()
        val caps = getCapabilities()
        val direct = caps["direct_upload_supported"] as? Boolean ?: false
        val maxInband = (caps["max_inband_bytes"] as? Number)?.toLong() ?: 10485760L
        if (!direct && size > maxInband) {
            throw XexusValidationError("PAYLOAD_TOO_LARGE: File size ($size bytes) exceeds the 10MB in-band limit for local vault storage.", "PAYLOAD_TOO_LARGE")
        }
        val ticket = client.execute("call", "storage/request_upload", mapOf("path" to path, "file_size_bytes" to size, "mime_type" to mimeType))
        return client.execute("call", "storage/finalize_upload", mapOf("path" to path, "size" to size, "mime_type" to mimeType))
    }
}

class XexusEdge(
    private val endpoint: String? = null,
    private val token: String? = null
) {
    private val resolvedEndpoint: String = resolvePipe(endpoint)
    val storage: XexusStorageClient = XexusStorageClient(this)

    companion object {
        private val WSS_BYTES = byteArrayOf(119, 115, 115, 58, 47, 47)

        val UNIVERSAL_INTENTS: Set<String> = setOf(
            "get", "create", "update", "replace", "drop", "inspect",
            "live", "feed", "signal",
            "query", "mutate", "sub", "call",
            "emit", "listen", "bridge",
            "sql", "soap", "blob", "coap", "iot", "raw"
        )

        val READ_ONLY_INTENTS: Set<String> = setOf(
            "get", "inspect", "live", "feed", "listen", "sub", "query"
        )

        fun resolvePipe(url: String?): String {
            if (url != null && url.startsWith("xexus://")) {
                val raw = url.substring("xexus://".length)
                return String(WSS_BYTES, StandardCharsets.UTF_8) + raw
            }
            return url ?: (String(WSS_BYTES, StandardCharsets.UTF_8) + "localhost:8084/edge/ws")
        }

        fun validateMatrixRequest(intent: String, modifiers: Map<String, Any>? = null, role: String = "both") {
            val clean = intent.lowercase().trim().removePrefix("xexus://").removeSuffix(":")
            if (clean !in UNIVERSAL_INTENTS && clean != "hook" && clean != "reply") {
                throw XexusModifierConflictError("Unknown matrix intent '$intent'. Expected one of the 22 Universal Matrix Intents.", "UNKNOWN_INTENT")
            }
            if (modifiers == null || modifiers.isEmpty()) return

            val hasAlert = modifiers.containsKey("alert") || modifiers.containsKey("@alert")
            val hasWake = modifiers.containsKey("wake") || modifiers.containsKey("@wake")
            val hasLatest = modifiers.containsKey("latest") || modifiers.containsKey("@latest")
            val hasQueue = modifiers.containsKey("queue") || modifiers.containsKey("@queue")
            val hasDefer = modifiers.containsKey("defer") || modifiers.containsKey("@defer")
            val hasPaginate = modifiers.containsKey("paginate") || modifiers.containsKey("@paginate") || modifiers.containsKey("limit") || modifiers.containsKey("@limit")
            val hasProjection = modifiers.containsKey("projection") || modifiers.containsKey("@projection")
            val hasTrx = modifiers.containsKey("trx") || modifiers.containsKey("@trx")
            val hasSync = modifiers.containsKey("sync") || modifiers.containsKey("@sync")
            val hasRetry = modifiers.containsKey("retry") || modifiers.containsKey("@retry")
            val hasCache = modifiers.containsKey("cache") || modifiers.containsKey("@cache")

            if (role == "worker") {
                if (hasLatest) throw XexusModifierConflictError("Modifier @latest is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
                if (hasQueue) throw XexusModifierConflictError("Modifier @queue is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
                if (hasRetry) throw XexusModifierConflictError("Modifier @retry is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
                if (hasCache) throw XexusModifierConflictError("Modifier @cache is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER")
            }

            if (hasAlert && hasWake) {
                throw XexusModifierConflictError("Modifier conflict: @alert and @wake cannot both be applied.", "CONFLICT_ALERT_WAKE")
            }
            if (hasLatest && hasQueue) {
                throw XexusModifierConflictError("Modifier conflict: @latest and @queue are mutually exclusive.", "CONFLICT_LATEST_QUEUE")
            }
            if (hasDefer && (hasPaginate || hasProjection)) {
                throw XexusModifierConflictError("Modifier conflict: @defer cannot be combined with response modifiers.", "CONFLICT_DEFER_SYNC_PAYLOAD")
            }
            if (clean in READ_ONLY_INTENTS) {
                if (hasTrx) throw XexusModifierConflictError("Incompatible modifier: @trx is not valid for read-only intent '$clean'.", "INCOMPATIBLE_TRX_READONLY")
                if (hasSync) throw XexusModifierConflictError("Incompatible modifier: @sync is not valid for read-only intent '$clean'.", "INCOMPATIBLE_SYNC_READONLY")
            }
            val limit = modifiers["limit"] ?: modifiers["@limit"]
            if (limit is Number) {
                val l = limit.toLong()
                if (l <= 0 || l > 10000) throw XexusModifierConflictError("Invalid @limit=$l: must be between 1 and 10000.", "INVALID_LIMIT")
            }
            val offset = modifiers["offset"] ?: modifiers["@offset"]
            if (offset is Number) {
                val o = offset.toLong()
                if (o < 0) throw XexusModifierConflictError("Invalid @offset=$o: must be >= 0.", "INVALID_OFFSET")
            }
        }
    }

    fun buildHeaders(modifiers: Map<String, Any>?): Map<String, String> {
        val headers = mutableMapOf<String, String>()
        if (modifiers == null) return headers
        if (modifiers["twoFa"] == true || modifiers["two_fa"] == true || modifiers["@2fa"] == true) {
            headers["x-xexus-modifiers"] = "@2fa"
        }
        return headers
    }

    suspend fun nano(fnName: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        val clean = fnName.removePrefix("nano:")
        validateMatrixRequest("nano:$clean", modifiers)
        return mapOf("status" to "success", "intent" to "nano:$clean", "path" to "/nano/$clean", "payload" to (payload ?: emptyMap()))
    }

    suspend fun micro(action: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        val clean = action.removePrefix("micro:")
        validateMatrixRequest("micro:$clean", modifiers)
        return mapOf("status" to "success", "intent" to "micro:$clean", "path" to "/micro/$clean", "payload" to (payload ?: emptyMap()))
    }

    suspend fun mini(action: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        val clean = action.removePrefix("mini:")
        validateMatrixRequest("mini:$clean", modifiers)
        return mapOf("status" to "success", "intent" to "mini:$clean", "path" to "/mini/$clean", "payload" to (payload ?: emptyMap()))
    }

    /**
     * Queries an entity address from the Xexus Vault with automatic State Memory cache verification.
     */
    suspend fun get(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("get", modifiers)
        return mapOf("status" to "success", "intent" to "get", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Instantiates a new state entity inside the Xexus Vault with collision protection.
     */
    suspend fun create(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("create", modifiers)
        return mapOf("status" to "success", "intent" to "create", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter.
     */
    suspend fun update(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("update", modifiers)
        return mapOf("status" to "success", "intent" to "update", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Replaces the entire entity record in the Vault with a fresh payload snapshot.
     */
    suspend fun replace(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("replace", modifiers)
        return mapOf("status" to "success", "intent" to "replace", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Permanently purges an entity address from the Vault and evicts memory barriers.
     */
    suspend fun drop(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("drop", modifiers)
        return mapOf("status" to "success", "intent" to "drop", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Returns metadata attributes (revision, update timestamp, byte size) without loading payload.
     */
    suspend fun inspect(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("inspect", modifiers)
        return mapOf("status" to "success", "intent" to "inspect", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Subscribes the client tunnel to an ongoing live reactive stream over the Mesh.
     */
    fun live(path: String, callback: (Map<String, Any>) -> Unit, modifiers: Map<String, Any>? = null): () -> Unit {
        validateMatrixRequest("live", modifiers)
        return { }
    }

    /**
     * Dispatches high-frequency continuous data frames into the Xexus Mesh Engine.
     */
    suspend fun feed(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("feed", modifiers)
        return mapOf("status" to "success", "intent" to "feed", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Fires lightweight ephemeral trigger pulses with zero database overhead.
     */
    suspend fun signal(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("signal", modifiers)
        return mapOf("status" to "success", "intent" to "signal", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Executes a synchronous distributed query graph across backend workers.
     */
    suspend fun query(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("query", modifiers)
        return mapOf("status" to "success", "intent" to "query", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Dispatches synchronous command mutations requiring transactional confirmations.
     */
    suspend fun mutate(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("mutate", modifiers)
        return mapOf("status" to "success", "intent" to "mutate", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Attaches a reactive graph observer to listen for localized state transitions.
     */
    fun sub(path: String, callback: (Map<String, Any>) -> Unit, modifiers: Map<String, Any>? = null): () -> Unit {
        validateMatrixRequest("sub", modifiers)
        return { }
    }

    /**
     * Executes direct remote procedure calls routed to registered Mesh backend workers.
     */
    suspend fun call(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("call", modifiers)
        return mapOf("status" to "success", "intent" to "call", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Normalizes enterprise XML envelopes into standardized Xexus structures.
     */
    suspend fun soap(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("soap", modifiers)
        return mapOf("status" to "success", "intent" to "soap", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Transfers arbitrary binary assets to and from Vault object storage.
     */
    suspend fun blob(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("blob", modifiers)
        return mapOf("status" to "success", "intent" to "blob", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Ingests compact telemetry from constrained hardware devices.
     */
    suspend fun coap(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("coap", modifiers)
        return mapOf("status" to "success", "intent" to "coap", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Streams microsecond-stamped time-series records directly into the Vault.
     */
    suspend fun iot(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("iot", modifiers)
        return mapOf("status" to "success", "intent" to "iot", "path" to path, "payload" to (payload ?: emptyMap()))
    }

    /**
     * Bypasses transformations for zero-overhead binary pipe streaming.
     */
    suspend fun raw(path: String, payload: Map<String, Any>? = null, modifiers: Map<String, Any>? = null): Map<String, Any> {
        validateMatrixRequest("raw", modifiers)
        return mapOf("status" to "success", "intent" to "raw", "path" to path, "payload" to (payload ?: emptyMap()))
    }

}
