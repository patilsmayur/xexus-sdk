# ==============================================================================
# XEXUS STORAGE CLIENT (xexus/storage/client.py)
# System: Xexus Storage Engine | Version: 2.0.0-Universal
# License: Proprietary & Strictly Confidential
# ==============================================================================

import json
import urllib.request
import urllib.error
from typing import Any, Callable, Dict, Optional, Union

class XexusStorageError(Exception):
    def __init__(self, message: str, code: str = "STORAGE_ERROR", status: int = 400):
        super().__init__(f"[Xexus Storage] {message}")
        self.message = message
        self.code = code
        self.status = status

class XexusStorageClient:
    def __init__(self, edge_client: Any):
        self._edge = edge_client

    async def get_capabilities(self) -> Dict[str, Any]:
        try:
            return await self._edge.call("storage/capabilities", {})
        except Exception:
            return {
                "provider": "local_vault",
                "direct_upload_supported": False,
                "direct_upload_enabled": False,
                "max_inband_bytes": 10485760,
                "max_direct_bytes": 10485760,
                "multipart_supported": False
            }

    async def get_read_url(self, path: str) -> str:
        res = await self._edge.call("storage/read_ticket", {"path": path})
        return res.get("url", res) if isinstance(res, dict) else str(res)

    async def upload(
        self,
        path: str,
        data: Union[bytes, bytearray, Any],
        mime_type: str = "application/octet-stream",
        metadata: Optional[Dict[str, str]] = None,
        public_read: bool = False,
        on_progress: Optional[Callable[[int, int, int], None]] = None
    ) -> Dict[str, Any]:
        size = len(data) if hasattr(data, "__len__") else 0

        # Step 1: Pre-upload client cutoff check for local vault limit (10MB)
        caps = await self.get_capabilities()
        if not caps.get("direct_upload_supported") and size > caps.get("max_inband_bytes", 10485760):
            raise XexusStorageError(
                f"PAYLOAD_TOO_LARGE: File size ({size} bytes) exceeds the 10MB in-band memory limit for local vault storage.",
                "PAYLOAD_TOO_LARGE",
                413
            )

        # Step 2: Acquire authorized upload ticket
        ticket = await self._edge.call("storage/request_upload", {
            "path": path,
            "file_size_bytes": size,
            "mime_type": mime_type,
            "metadata": metadata or {},
            "public_read": public_read
        })

        if not ticket or not ticket.get("upload_url"):
            raise XexusStorageError("Failed to acquire storage upload ticket", "TICKET_ACQUISITION_FAILED", 500)

        upload_url = ticket.get("upload_url")
        upload_method = ticket.get("upload_method", "PUT")
        headers = ticket.get("headers", {})

        # Step 3: Direct-to-bucket single PUT or multipart upload
        if not ticket.get("is_multipart"):
            req = urllib.request.Request(upload_url, data=data, headers=headers, method=upload_method)
            try:
                with urllib.request.urlopen(req) as resp:
                    if resp.status < 200 or resp.status >= 300:
                        raise XexusStorageError(f"Direct upload failed with status {resp.status}", "UPLOAD_FAILED", resp.status)
            except urllib.error.HTTPError as e:
                raise XexusStorageError(f"Direct upload HTTP error: {e}", "UPLOAD_FAILED", e.code)
            if on_progress:
                on_progress(100, size, size)
        else:
            part_size = ticket.get("part_size", 25 * 1024 * 1024)
            urls = ticket.get("multipart_urls", [upload_url])
            bytes_uploaded = 0
            for i, part_url in enumerate(urls):
                start = i * part_size
                end = min(start + part_size, size)
                chunk = data[start:end]
                req = urllib.request.Request(part_url, data=chunk, headers={"Content-Type": mime_type}, method="PUT")
                with urllib.request.urlopen(req) as resp:
                    if resp.status < 200 or resp.status >= 300:
                        raise XexusStorageError(f"Part {i+1} upload failed", "UPLOAD_FAILED", resp.status)
                bytes_uploaded += len(chunk)
                if on_progress:
                    on_progress(int((bytes_uploaded / size) * 100), bytes_uploaded, size)

        # Step 4: Finalize upload with Xexus Core
        receipt = await self._edge.call("storage/finalize_upload", {
            "path": path,
            "upload_id": ticket.get("upload_id", "single_put"),
            "size": size,
            "mime_type": mime_type
        })
        return receipt