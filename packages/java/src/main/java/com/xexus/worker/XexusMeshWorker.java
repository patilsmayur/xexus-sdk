// ==============================================================================
// XEXUS MESH WORKER (com.xexus.worker.XexusMeshWorker.java)
// System: Xexus Mesh Engine | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package com.xexus.worker;

import java.io.*;
import java.net.Socket;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;

class XexusMeshLink {
    private Socket socket;

    public void connect(String host, int port) throws IOException {
        this.socket = new Socket(host, port);
    }

    public void write(String data) throws IOException {
        if (socket != null && !socket.isClosed()) {
            BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(socket.getOutputStream()));
            writer.write(data);
            writer.newLine();
            writer.flush();
        }
    }
}

public class XexusMeshWorker {
    private final String host;
    private final int port;
    private final String serviceKey;
    private final Map<String, Function<Map<String, Object>, Map<String, Object>>> handlers = new ConcurrentHashMap<>();

    public XexusMeshWorker() {
        this(null, null);
    }

    public XexusMeshWorker(String endpoint, String serviceKey) {
        String target = endpoint != null ? endpoint : System.getenv("XEXUS_MESH_URL");
        if (target == null) target = "localhost:4222";
        target = target.replaceFirst("^[a-z]+://", "");
        String[] parts = target.split(":");
        this.host = parts[0].isEmpty() ? "localhost" : parts[0];
        this.port = parts.length > 1 ? Integer.parseInt(parts[1]) : 4222;
        this.serviceKey = serviceKey != null ? serviceKey : System.getenv("XEXUS_SERVICE_KEY");
    }

    public String getHost() { return this.host; }
    public int getPort() { return this.port; }

    public XexusMeshWorker handle(String path, Function<Map<String, Object>, Map<String, Object>> handler) {
        return handle(path, "call", null, handler);
    }

    public XexusMeshWorker handle(String path, String intent, Map<String, Object> modifiers, Function<Map<String, Object>, Map<String, Object>> handler) {
        if (modifiers != null || (intent != null && !intent.equals("call"))) {
            com.xexus.edge.XexusEdge.validateMatrixRequest(intent != null ? intent : "call", modifiers, "worker");
        }
        this.handlers.put(path, handler);
        return this;
    }

    public Map<String, Function<Map<String, Object>, Map<String, Object>>> getHandlers() {
        return this.handlers;
    }

    public void emit(String channel, Map<String, Object> payload) {
        emit(channel, payload, null);
    }

    public void emit(String channel, Map<String, Object> payload, Map<String, Object> modifiers) {
        if (modifiers != null) {
            com.xexus.edge.XexusEdge.validateMatrixRequest("emit", modifiers, "worker");
        }
        // Broadcasts pulse across Xexus Mesh Engine
    }

    public void start() {
        // Starts background Mesh TCP loop
    }
}
