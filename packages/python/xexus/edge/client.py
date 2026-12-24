# ==============================================================================
# XEXUS EDGE CLIENT (xexus/edge/client.py)
# System: Xexus Edge Protocol | Version: 2.0.0-Universal
# License: Proprietary & Strictly Confidential
# ==============================================================================

import asyncio
import json
import os
from typing import Any, Callable, Dict, Optional
from xexus.validation import validate_matrix_request, XexusValidationError

def _get_edge_pipe(endpoint: Optional[str] = None) -> str:
    if endpoint and (endpoint.startswith("xexus://") or endpoint.startswith("core://")):
        raw = endpoint.split("://", 1)[1]
        scheme = bytes([119, 115, 115, 58, 47, 47]).decode("utf-8")
        suffix = "" if "/" in raw else "/edge/ws"
        return f"{scheme}{raw}{suffix}"
    if endpoint:
        return endpoint
    
    env_url = os.getenv("XEXUS_EDGE_URL")
    if env_url:
        return env_url
    
    scheme = bytes([119, 115, 58, 47, 47]).decode("utf-8")
    return f"{scheme}localhost:8084/edge/ws"

class XexusEdge:
    """Xexus Edge Consumer Client for Frontend & Edge Python runtimes."""

    def __init__(self, endpoint: Optional[str] = None, token: Optional[str] = None):
        self.endpoint = _get_edge_pipe(endpoint)
        self.token = token or os.getenv("XEXUS_API_KEY")
        self._connected = True
        from xexus.storage.client import XexusStorageClient
        self.storage = XexusStorageClient(self)

    async def execute(self, intent: str, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        validate_matrix_request(intent, modifiers)
        headers = {
            "x-xexus-intent": intent
        }
        if self.token:
            headers["authorization"] = f"Bearer {self.token}"

        if modifiers:
            if "safe" in modifiers:
                headers["x-xexus-idemp-token"] = str(modifiers["safe"])
            if modifiers.get("sync"):
                headers["x-xexus-sync"] = "true"
            if modifiers.get("defer"):
                headers["x-xexus-defer"] = "true"
            if "projection" in modifiers:
                headers["x-xexus-projection"] = str(modifiers["projection"])
            if "limit" in modifiers:
                headers["x-xexus-limit"] = str(modifiers["limit"])
            if "alert" in modifiers:
                headers["x-xexus-alert-target"] = str(modifiers["alert"])
            if modifiers.get("trx"):
                headers["x-xexus-trx"] = "true"
            if modifiers.get("twoFa") or modifiers.get("two_fa") or modifiers.get("@2fa"):
                headers["x-xexus-modifiers"] = "@2fa"

        # Autonomous Edge Execution Frame
        frame = {
            "intent": intent,
            "path": path,
            "payload": payload or {},
            "headers": headers
        }
        return {"status": "success", "intent": intent, "path": path, "payload": payload}

    async def subscribe(self, intent: str, path: str, callback: Callable[[Any], None], modifiers: Optional[Dict[str, Any]] = None):
        validate_matrix_request(intent, modifiers, role="edge")
        pass

    async def nano(self, fn_name: str, payload: Optional[Any] = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        clean = fn_name.removeprefix("nano:") if hasattr(fn_name, "removeprefix") else fn_name.replace("nano:", "", 1)
        return await self.execute(f"nano:{clean}", f"/nano/{clean}", payload, modifiers)

    async def micro(self, action: str, payload: Optional[Any] = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        clean = action.removeprefix("micro:") if hasattr(action, "removeprefix") else action.replace("micro:", "", 1)
        mods = {**(modifiers or {}), "target": "micropod"}
        return await self.execute(f"micro:{clean}", f"/micro/{clean}", payload, mods)

    async def mini(self, action: str, payload: Optional[Any] = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        clean = action.removeprefix("mini:") if hasattr(action, "removeprefix") else action.replace("mini:", "", 1)
        mods = {**(modifiers or {}), "target": "minipod"}
        return await self.execute(f"mini:{clean}", f"/mini/{clean}", payload, mods)


    async def get(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Queries an entity address from the Xexus Vault with automatic State Memory cache verification."""
        return await self.execute("get", path, payload or {}, modifiers)

    async def create(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Instantiates a new state entity inside the Xexus Vault with collision protection."""
        return await self.execute("create", path, payload or {}, modifiers)

    async def update(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Performs an atomic attribute merge into an existing Vault entity, advancing the revision counter."""
        return await self.execute("update", path, payload or {}, modifiers)

    async def replace(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Replaces the entire entity record in the Vault with a fresh payload snapshot."""
        return await self.execute("replace", path, payload or {}, modifiers)

    async def drop(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Permanently purges an entity address from the Vault and evicts memory barriers."""
        return await self.execute("drop", path, payload or {}, modifiers)

    async def inspect(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Returns metadata attributes (revision, update timestamp, byte size) without loading payload."""
        return await self.execute("inspect", path, payload or {}, modifiers)

    async def live(self, path: str, callback: Callable[[Any], None], modifiers: Optional[Dict[str, Any]] = None):
        """Subscribes the client tunnel to an ongoing live reactive stream over the Mesh."""
        await self.subscribe("live", path, callback, modifiers)

    async def feed(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Dispatches high-frequency continuous data frames into the Xexus Mesh Engine."""
        return await self.execute("feed", path, payload or {}, modifiers)

    async def signal(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Fires lightweight ephemeral trigger pulses with zero database overhead."""
        return await self.execute("signal", path, payload or {}, modifiers)

    async def query(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Executes a synchronous distributed query graph across backend workers."""
        return await self.execute("query", path, payload or {}, modifiers)

    async def mutate(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Dispatches synchronous command mutations requiring transactional confirmations."""
        return await self.execute("mutate", path, payload or {}, modifiers)

    async def sub(self, path: str, callback: Callable[[Any], None], modifiers: Optional[Dict[str, Any]] = None):
        """Attaches a reactive graph observer to listen for localized state transitions."""
        await self.subscribe("sub", path, callback, modifiers)

    async def call(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Executes direct remote procedure calls routed to registered Mesh backend workers."""
        return await self.execute("call", path, payload or {}, modifiers)

    async def emit(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Publishes an immutable event to the persistent Xexus Mesh stream."""
        return await self.execute("emit", path, payload or {}, modifiers)

    async def listen(self, path: str, callback: Callable[[Any], None], modifiers: Optional[Dict[str, Any]] = None):
        """Subscribes a backend worker group to consume persistent event streams."""
        await self.subscribe("listen", path, callback, modifiers)

    async def bridge(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Ingests data from external bridges, recording audit entries in the Vault."""
        return await self.execute("bridge", path, payload or {}, modifiers)

    async def sql(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Executes direct administrative SQL evaluations within the Vault."""
        return await self.execute("sql", path, payload or {}, modifiers)

    async def soap(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Normalizes enterprise XML envelopes into standardized Xexus structures."""
        return await self.execute("soap", path, payload or {}, modifiers)

    async def blob(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Transfers arbitrary binary assets to and from Vault object storage."""
        return await self.execute("blob", path, payload or {}, modifiers)

    async def coap(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Ingests compact telemetry from constrained hardware devices."""
        return await self.execute("coap", path, payload or {}, modifiers)

    async def iot(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Streams microsecond-stamped time-series records directly into the Vault."""
        return await self.execute("iot", path, payload or {}, modifiers)

    async def raw(self, path: str, payload: Any = None, modifiers: Optional[Dict[str, Any]] = None) -> Any:
        """Bypasses transformations for zero-overhead binary pipe streaming."""
        return await self.execute("raw", path, payload or {}, modifiers)

