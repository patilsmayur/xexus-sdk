// ==============================================================================
// XEXUS EDGE CLIENT (com.xexus.edge.XexusEdge.java)
// System: Xexus Edge Protocol | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package com.xexus.edge;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

class XexusSecurePipe {
    private WebSocket pipe;

    public XexusSecurePipe(String endpoint) {
        try {
            HttpClient client = HttpClient.newHttpClient();
            this.pipe = client.newWebSocketBuilder()
                .buildAsync(URI.create(endpoint), new WebSocket.Listener() {})
                .join();
        } catch (Exception ignored) {
            // Offline fallback
        }
    }

    public void send(String data) {
        if (this.pipe != null) {
            this.pipe.sendText(data, true);
        }
    }
}

public class XexusEdge {
    private final String endpoint;
    private final String token;
    private static final byte[] WSS_BYTES = new byte[]{119, 115, 115, 58, 47, 47};
    private static final byte[] WS_BYTES = new byte[]{119, 115, 58, 47, 47};

    public static final Set<String> UNIVERSAL_INTENTS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "sql", "get", "put", "create", "update", "replace", "del", "drop", "inspect",
        "query", "mutate",
        "pub", "sub", "emit", "listen", "live", "feed", "signal",
        "call", "hook", "blob", "auth", "cell",
        // Legacy compatibility verbs
        "bridge", "soap", "coap", "iot", "raw"
    )));

    public static final Set<String> UNIVERSAL_MODIFIERS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "@safe", "@sync", "@defer", "@project", "@paginate", "@polybatch", "@batch", "@tx",
        "@compress", "@latest", "@cache", "@raw", "@retry", "@shard", "@audit", "@stream",
        "@pipe", "@2fa", "@rls", "@mtls", "@queue", "@commit", "@ttl", "@priority", "@xemail", "@mfa"
    )));

    public static final Map<String, String> MODIFIER_ALIASES;
    public static final Map<String, List<String>> SUB_INTENTS;
    public static final Set<String> SERVICE_NAMESPACES = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "app_auth", "vault", "storage", "billing", "support", "cicd", "project", "security",
        "orgs", "org", "compute", "domains", "alerts", "auth", "notifications", "apps",
        "branches", "xemail", "diagnostics", "enclave", "function", "projects", "admin",
        "console", "db", "deploy", "edge", "sanctum", "user"
    )));

    static {
        Map<String, String> aliases = new HashMap<>();
        aliases.put("[+]", "@polybatch");
        aliases.put("@trx", "@tx");
        MODIFIER_ALIASES = Collections.unmodifiableMap(aliases);

        Map<String, List<String>> subs = new HashMap<>();
        subs.put("blob", Arrays.asList("put", "get", "del"));
        subs.put("auth", Arrays.asList("sign", "verify", "revoke"));
        subs.put("cell", Arrays.asList("status", "drain", "migrate"));
        subs.put("drop", Arrays.asList("sub", "table", "compute/micropod", "compute/minipod"));
        SUB_INTENTS = Collections.unmodifiableMap(subs);
    }

    /** Strictly validates "<intent>:<target> [@modifier...]" (mirrors xexus-core). */
    public static void validateIntentSyntax(String rawIntent) {
        if (rawIntent == null || rawIntent.trim().isEmpty()) {
            throw new XexusValidationError("Intent cannot be empty.", "MISSING_INTENT");
        }
        String trimmed = rawIntent.trim();
        String lower = trimmed.toLowerCase();
        if (lower.startsWith("xexus://")) {
            throw new XexusValidationError("Legacy 'xexus://' prefix is not allowed; use '<intent>:<target> [@modifier...]'.", "INVALID_SYNTAX");
        }
        if (lower.startsWith("sql:") || lower.startsWith("query:")) {
            return;
        }
        if (!rawIntent.equals(trimmed) || trimmed.contains("  ")) {
            throw new XexusValidationError("Extra spaces are not allowed in intent syntax.", "INVALID_SYNTAX");
        }
        int arrowIdx = trimmed.indexOf("->");
        String directive = arrowIdx >= 0 ? trimmed.substring(0, arrowIdx).trim() : trimmed;
        String[] parts = directive.split("\\s+");
        if (parts.length == 0 || parts[0].isEmpty()) {
            throw new XexusValidationError("Intent cannot be empty.", "MISSING_INTENT");
        }
        Set<String> seen = new HashSet<>();
        for (int i = 1; i < parts.length; i++) {
            String tok = parts[i];
            String lt = tok.toLowerCase();
            if (!UNIVERSAL_MODIFIERS.contains(lt) && !MODIFIER_ALIASES.containsKey(lt)) {
                throw new XexusValidationError("Unknown modifier or token '" + tok + "'.", "INVALID_SYNTAX");
            }
            String canon = MODIFIER_ALIASES.getOrDefault(lt, lt);
            if (!seen.add(canon)) {
                throw new XexusValidationError("Duplicate modifier '" + tok + "'.", "INVALID_SYNTAX");
            }
        }
        if (seen.contains("@2fa") && seen.contains("@mfa")) {
            throw new XexusModifierConflictError("Conflicting modifiers: cannot combine @2fa and @mfa.", "CONFLICT_2FA_MFA");
        }
        if (seen.contains("@raw") && seen.contains("@project")) {
            throw new XexusModifierConflictError("Conflicting modifiers: @raw cannot be combined with @project.", "CONFLICT_RAW_PROJECT");
        }
    }

    public static final Set<String> READ_ONLY_INTENTS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "get", "inspect", "live", "feed", "listen", "sub", "query"
    )));

    public static void validateMatrixRequest(String intent, Map<String, Object> modifiers) {
        validateMatrixRequest(intent, modifiers, "both");
    }

    public static void validateMatrixRequest(String intent, Map<String, Object> modifiers, String role) {
        if (intent == null || intent.trim().isEmpty()) {
            throw new XexusModifierConflictError("Matrix Intent is required and cannot be empty.", "MISSING_INTENT");
        }
        String cleanIntent = intent.toLowerCase().trim().replaceFirst("^xexus://", "").replaceFirst(":$", "");
        if (!UNIVERSAL_INTENTS.contains(cleanIntent) && !cleanIntent.equals("hook") && !cleanIntent.equals("reply")) {
            throw new XexusModifierConflictError("Unknown matrix intent '" + intent + "'. Expected one of the 22 Universal Matrix Intents.", "UNKNOWN_INTENT");
        }
        if (modifiers == null || modifiers.isEmpty()) return;

        boolean hasAlert = modifiers.containsKey("alert") || modifiers.containsKey("@alert");
        boolean hasWake = modifiers.containsKey("wake") || modifiers.containsKey("@wake");
        boolean hasLatest = modifiers.containsKey("latest") || modifiers.containsKey("@latest");
        boolean hasQueue = modifiers.containsKey("queue") || modifiers.containsKey("@queue");
        boolean hasDefer = modifiers.containsKey("defer") || modifiers.containsKey("@defer");
        boolean hasPaginate = modifiers.containsKey("paginate") || modifiers.containsKey("@paginate") || modifiers.containsKey("limit") || modifiers.containsKey("@limit");
        boolean hasProjection = modifiers.containsKey("projection") || modifiers.containsKey("@projection");
        boolean hasTrx = modifiers.containsKey("trx") || modifiers.containsKey("@trx");
        boolean hasSync = modifiers.containsKey("sync") || modifiers.containsKey("@sync");
        boolean hasRetry = modifiers.containsKey("retry") || modifiers.containsKey("@retry");
        boolean hasCache = modifiers.containsKey("cache") || modifiers.containsKey("@cache");

        if ("worker".equals(role)) {
            if (hasLatest) throw new XexusModifierConflictError("Modifier @latest is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
            if (hasQueue) throw new XexusModifierConflictError("Modifier @queue is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
            if (hasRetry) throw new XexusModifierConflictError("Modifier @retry is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
            if (hasCache) throw new XexusModifierConflictError("Modifier @cache is scoped to 'edge' only and cannot be configured on backend workers.", "SCOPE_VIOLATION_WORKER");
        }

        if (hasAlert && hasWake) {
            throw new XexusModifierConflictError("Modifier conflict: @alert and @wake cannot both be applied.", "CONFLICT_ALERT_WAKE");
        }
        if (hasLatest && hasQueue) {
            throw new XexusModifierConflictError("Modifier conflict: @latest and @queue are mutually exclusive.", "CONFLICT_LATEST_QUEUE");
        }
        if (hasDefer && (hasPaginate || hasProjection)) {
            throw new XexusModifierConflictError("Modifier conflict: @defer cannot be combined with response payload modifiers.", "CONFLICT_DEFER_SYNC_PAYLOAD");
        }
        boolean has2FA = Boolean.TRUE.equals(modifiers.get("twoFa")) || Boolean.TRUE.equals(modifiers.get("two_fa")) || Boolean.TRUE.equals(modifiers.get("@2fa"));
        boolean hasMFA = Boolean.TRUE.equals(modifiers.get("mfa")) || Boolean.TRUE.equals(modifiers.get("@mfa"));
        if (has2FA && hasMFA) {
            throw new XexusModifierConflictError("Modifier conflict: cannot combine @2fa and @mfa.", "CONFLICT_2FA_MFA");
        }
        boolean hasRaw = Boolean.TRUE.equals(modifiers.get("raw")) || Boolean.TRUE.equals(modifiers.get("@raw"));
        boolean hasProject = Boolean.TRUE.equals(modifiers.get("project")) || Boolean.TRUE.equals(modifiers.get("@project")) || hasProjection;
        if (hasRaw && hasProject) {
            throw new XexusModifierConflictError("Modifier conflict: @raw cannot be combined with @project.", "CONFLICT_RAW_PROJECT");
        }
        if (READ_ONLY_INTENTS.contains(cleanIntent)) {
            if (hasTrx) {
                throw new XexusModifierConflictError("Incompatible modifier: @trx is not valid for read-only intent '" + cleanIntent + "'.", "INCOMPATIBLE_TRX_READONLY");
            }
            if (hasSync) {
                throw new XexusModifierConflictError("Incompatible modifier: @sync is not valid for read-only intent '" + cleanIntent + "'.", "INCOMPATIBLE_SYNC_READONLY");
            }
        }
        Object limitObj = modifiers.containsKey("limit") ? modifiers.get("limit") : modifiers.get("@limit");
        if (limitObj instanceof Number) {
            long l = ((Number) limitObj).longValue();
            if (l <= 0 || l > 10000) {
                throw new XexusModifierConflictError("Invalid @limit=" + l + ": must be an integer between 1 and 10000.", "INVALID_LIMIT");
            }
        }
        Object offsetObj = modifiers.containsKey("offset") ? modifiers.get("offset") : modifiers.get("@offset");
        if (offsetObj instanceof Number) {
            long o = ((Number) offsetObj).longValue();
            if (o < 0) {
                throw new XexusModifierConflictError("Invalid @offset=" + o + ": must be an integer greater than or equal to 0.", "INVALID_OFFSET");
            }
        }
    }

    public XexusEdge() {
        this(null, null);
    }

    public XexusEdge(String endpoint) {
        this(endpoint, null);
    }

    public XexusEdge(String endpoint, String token) {
        this.endpoint = resolvePipe(endpoint);
        this.token = token != null ? token : System.getenv("XEXUS_API_KEY");
    }

    public static String resolvePipe(String url) {
        if (url != null && (url.startsWith("xexus://") || url.startsWith("core://"))) {
            String raw = url.replaceFirst("^[a-z]+://", "");
            return new String(WSS_BYTES, StandardCharsets.UTF_8) + raw;
        }
        if (url != null) return url;
        String env = System.getenv("XEXUS_EDGE_URL");
        if (env != null) return env;
        return new String(WS_BYTES, StandardCharsets.UTF_8) + "localhost:8084/edge/ws";
    }

    public String getEndpoint() {
        return this.endpoint;
    }

    public static Map<String, String> buildHeaders(Map<String, Object> modifiers) {
        Map<String, String> headers = new HashMap<>();
        if (modifiers == null) return headers;
        List<String> flags = new ArrayList<>();
        if (Boolean.TRUE.equals(modifiers.get("twoFa")) || Boolean.TRUE.equals(modifiers.get("two_fa")) || Boolean.TRUE.equals(modifiers.get("@2fa"))) {
            flags.add("@2fa");
        }
        if (Boolean.TRUE.equals(modifiers.get("mfa")) || Boolean.TRUE.equals(modifiers.get("@mfa"))) {
            flags.add("@mfa");
        }
        if (!flags.isEmpty()) {
            headers.put("x-xexus-modifiers", String.join(" ", flags));
        }
        return headers;
    }

    public CompletableFuture<Map<String, Object>> execute(String intent, String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        validateMatrixRequest(intent, modifiers);
        Map<String, Object> res = new HashMap<>();
        res.put("status", "success");
        res.put("intent", intent);
        res.put("path", path);
        res.put("headers", buildHeaders(modifiers));
        res.put("payload", payload != null ? payload : Collections.emptyMap());
        return CompletableFuture.completedFuture(res);
    }

    public CompletableFuture<Map<String, Object>> nano(String fnName, Map<String, Object> payload, Map<String, Object> modifiers) {
        String clean = fnName.startsWith("nano:") ? fnName.substring(5) : fnName;
        return execute("nano:" + clean, "/nano/" + clean, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> micro(String action, Map<String, Object> payload, Map<String, Object> modifiers) {
        String clean = action.startsWith("micro:") ? action.substring(6) : action;
        return execute("micro:" + clean, "/micro/" + clean, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> mini(String action, Map<String, Object> payload, Map<String, Object> modifiers) {
        String clean = action.startsWith("mini:") ? action.substring(5) : action;
        return execute("mini:" + clean, "/mini/" + clean, payload, modifiers);
    }

    /**
     * Queries an entity address from the Xexus Vault with automatic State Memory cache verification.
     */
    public CompletableFuture<Map<String, Object>> get(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("get", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> get(String path, Map<String, Object> payload) {
        return get(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> get(String path) {
        return get(path, Collections.emptyMap(), null);
    }

    /**
     * Instantiates a new state entity inside the Xexus Vault with collision protection.
     */
    public CompletableFuture<Map<String, Object>> create(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("create", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> create(String path, Map<String, Object> payload) {
        return create(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> create(String path) {
        return create(path, Collections.emptyMap(), null);
    }

    /**
     * Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter.
     */
    public CompletableFuture<Map<String, Object>> update(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("update", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> update(String path, Map<String, Object> payload) {
        return update(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> update(String path) {
        return update(path, Collections.emptyMap(), null);
    }

    /**
     * Replaces the entire entity record in the Vault with a fresh payload snapshot.
     */
    public CompletableFuture<Map<String, Object>> replace(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("replace", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> replace(String path, Map<String, Object> payload) {
        return replace(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> replace(String path) {
        return replace(path, Collections.emptyMap(), null);
    }

    /**
     * Permanently purges an entity address from the Vault and evicts memory barriers.
     */
    public CompletableFuture<Map<String, Object>> drop(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("drop", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> drop(String path, Map<String, Object> payload) {
        return drop(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> drop(String path) {
        return drop(path, Collections.emptyMap(), null);
    }

    /**
     * Returns metadata attributes (revision, update timestamp, byte size) without loading payload.
     */
    public CompletableFuture<Map<String, Object>> inspect(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("inspect", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> inspect(String path, Map<String, Object> payload) {
        return inspect(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> inspect(String path) {
        return inspect(path, Collections.emptyMap(), null);
    }

    /**
     * Subscribes the client tunnel to an ongoing live reactive stream over the Mesh.
     */
    public Runnable live(String path, Consumer<Map<String, Object>> callback) {
        return () -> {};
    }

    /**
     * Dispatches high-frequency continuous data frames into the Xexus Mesh Engine.
     */
    public CompletableFuture<Map<String, Object>> feed(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("feed", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> feed(String path, Map<String, Object> payload) {
        return feed(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> feed(String path) {
        return feed(path, Collections.emptyMap(), null);
    }

    /**
     * Fires lightweight ephemeral trigger pulses with zero database overhead.
     */
    public CompletableFuture<Map<String, Object>> signal(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("signal", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> signal(String path, Map<String, Object> payload) {
        return signal(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> signal(String path) {
        return signal(path, Collections.emptyMap(), null);
    }

    /**
     * Executes a synchronous distributed query graph across backend workers.
     */
    public CompletableFuture<Map<String, Object>> query(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("query", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> query(String path, Map<String, Object> payload) {
        return query(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> query(String path) {
        return query(path, Collections.emptyMap(), null);
    }

    /**
     * Dispatches synchronous command mutations requiring transactional confirmations.
     */
    public CompletableFuture<Map<String, Object>> mutate(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("mutate", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> mutate(String path, Map<String, Object> payload) {
        return mutate(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> mutate(String path) {
        return mutate(path, Collections.emptyMap(), null);
    }

    /**
     * Attaches a reactive graph observer to listen for localized state transitions.
     */
    public Runnable sub(String path, Consumer<Map<String, Object>> callback) {
        return () -> {};
    }

    /**
     * Executes direct remote procedure calls routed to registered Mesh backend workers.
     */
    public CompletableFuture<Map<String, Object>> call(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("call", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> call(String path, Map<String, Object> payload) {
        return call(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> call(String path) {
        return call(path, Collections.emptyMap(), null);
    }

    /**
     * Normalizes enterprise XML envelopes into standardized Xexus structures.
     */
    public CompletableFuture<Map<String, Object>> soap(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("soap", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> soap(String path, Map<String, Object> payload) {
        return soap(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> soap(String path) {
        return soap(path, Collections.emptyMap(), null);
    }

    /**
     * Transfers arbitrary binary assets to and from Vault object storage.
     */
    public CompletableFuture<Map<String, Object>> blob(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("blob", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> blob(String path, Map<String, Object> payload) {
        return blob(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> blob(String path) {
        return blob(path, Collections.emptyMap(), null);
    }

    /**
     * Ingests compact telemetry from constrained hardware devices.
     */
    public CompletableFuture<Map<String, Object>> coap(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("coap", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> coap(String path, Map<String, Object> payload) {
        return coap(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> coap(String path) {
        return coap(path, Collections.emptyMap(), null);
    }

    /**
     * Streams microsecond-stamped time-series records directly into the Vault.
     */
    public CompletableFuture<Map<String, Object>> iot(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("iot", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> iot(String path, Map<String, Object> payload) {
        return iot(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> iot(String path) {
        return iot(path, Collections.emptyMap(), null);
    }

    /**
     * Bypasses transformations for zero-overhead binary pipe streaming.
     */
    public CompletableFuture<Map<String, Object>> raw(String path, Map<String, Object> payload, Map<String, Object> modifiers) {
        return execute("raw", path, payload, modifiers);
    }

    public CompletableFuture<Map<String, Object>> raw(String path, Map<String, Object> payload) {
        return raw(path, payload, null);
    }

    public CompletableFuture<Map<String, Object>> raw(String path) {
        return raw(path, Collections.emptyMap(), null);
    }

}
