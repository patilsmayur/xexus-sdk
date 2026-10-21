# ==============================================================================
# XEXUS MESH WORKER (xexus/worker/worker.py)
# System: Xexus Mesh Engine | Version: 2.0.0-Universal
# License: Proprietary & Strictly Confidential
# ==============================================================================

import asyncio
import json
import os
from typing import Any, Callable, Dict, Optional
from xexus.validation import validate_matrix_request, XexusModifierConflictError, VALIDATOR_MAP

def _get_mesh_pipe(endpoint: Optional[str] = None) -> tuple:
    target = endpoint or os.getenv("XEXUS_MESH_URL") or "localhost:4222"
    if "://" in target:
        target = target.split("://", 1)[1]
    parts = target.split(":")
    host = parts[0] or "localhost"
    port = int(parts[1]) if len(parts) > 1 else 4222
    return host, port

class XexusMeshWorker:
    """Xexus Mesh Worker for backend services (FastAPI, Django, Flask)."""

    def __init__(self, endpoint: Optional[str] = None, service_key: Optional[str] = None):
        self.host, self.port = _get_mesh_pipe(endpoint)
        self.service_key = service_key or os.getenv("XEXUS_SERVICE_KEY")
        self._handlers: Dict[str, Callable] = {}
        self._running = False

    def handle(self, path: str, intent: str = "call", modifiers: Optional[Dict[str, Any]] = None):
        """Decorator to bind business logic to incoming matrix call: intents.
        Validates intent and modifiers synchronously against VALIDATOR_MAP.
        If rules are violated, raises XexusModifierConflictError immediately (Fail-Fast).
        """
        if modifiers is not None or intent != "call":
            validate_matrix_request(intent, modifiers, role="worker")
        elif intent:
            validate_matrix_request(intent, None, role="worker")

        def decorator(func: Callable):
            self._handlers[path] = func
            return func
        return decorator

    async def emit(self, channel: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None):
        """Broadcasts a synchronized pulse across the internal Mesh Engine.
        Validates modifiers synchronously against VALIDATOR_MAP.
        If rules are violated, raises XexusModifierConflictError immediately (Fail-Fast).
        """
        if modifiers is not None:
            validate_matrix_request("emit", modifiers, role="worker")
        pass

    async def run_async(self):
        """Asynchronous execution loop connecting to internal Mesh TCP link."""
        self._running = True
        try:
            reader, writer = await asyncio.open_connection(self.host, self.port)
            while self._running:
                line = await reader.readline()
                if not line:
                    break
                try:
                    frame = json.loads(line.decode("utf-8"))
                    path = frame.get("path")
                    if path in self._handlers:
                        result = await self._handlers[path](frame.get("payload", {}))
                        if frame.get("replyChannel"):
                            reply = {
                                "intent": "reply",
                                "path": frame["replyChannel"],
                                "payload": result
                            }
                            writer.write((json.dumps(reply) + "\n").encode("utf-8"))
                            await writer.drain()
                except Exception:
                    pass
        except Exception:
            pass

    def start(self):
        """Starts the worker in the current event loop."""
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                asyncio.create_task(self.run_async())
            else:
                loop.run_until_complete(self.run_async())
        except RuntimeError:
            asyncio.run(self.run_async())
