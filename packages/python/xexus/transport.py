# ==============================================================================
# XEXUS HYPER TRANSPORT (xexus/transport.py)
# Rolling Cryptographic 0-RTT Fast-Resume Signer, Dual-Lane Constants & Roaming
# ==============================================================================

import hashlib
import hmac
import struct
import time
from typing import Any, Dict, Set

CONTROL_LANE_THRESHOLD_BYTES = 4096
BULK_LANE_IDLE_TIMEOUT_MS = 15000


class FastResumeSigner:
    """Rolling 128-bit truncated HMAC-SHA256 0-RTT fast-resume proof signer."""

    def __init__(self, session_id: str, session_secret_hex: str, reconnect_counter: int = 0):
        self.session_id = session_id
        self._secret_bytes = bytes.fromhex(session_secret_hex.strip())
        self.counter = int(reconnect_counter or 0)

    def next_proof(self, unix_time_sec: int = 0) -> Dict[str, Any]:
        if unix_time_sec <= 0:
            unix_time_sec = int(time.time())
        self.counter += 1
        step = unix_time_sec // 30

        sid_bytes = self.session_id[:160].encode("utf-8")
        msg = sid_bytes + struct.pack(">QQ", step, self.counter)
        digest = hmac.new(self._secret_bytes, msg, hashlib.sha256).digest()
        proof16 = digest[:16]

        return {
            "session_id": self.session_id,
            "unix_time": unix_time_sec,
            "counter": self.counter,
            "proof_hex": proof16.hex(),
        }


class RoamingManager:
    """Make-Before-Break network roaming & sequence deduplication manager."""

    def __init__(self, signer: FastResumeSigner, initial_seq: int = 0, max_seen_history: int = 2048):
        self.signer = signer
        self.last_acked_seq = initial_seq
        self._seen_seqs: Set[int] = set()
        self._seen_order: list[int] = []
        self._max_seen_history = max_seen_history

    def accept_sequenced_event(self, seq: int) -> bool:
        if seq <= self.last_acked_seq or seq in self._seen_seqs:
            return False
        self._seen_seqs.add(seq)
        self._seen_order.append(seq)
        if seq > self.last_acked_seq:
            self.last_acked_seq = seq
        if len(self._seen_seqs) > self._max_seen_history:
            oldest = self._seen_order.pop(0)
            self._seen_seqs.discard(oldest)
        return True

    def build_handover_resume_packet(self, unix_time_sec: int = 0) -> Dict[str, Any]:
        proof = self.signer.next_proof(unix_time_sec)
        proof["last_acked_seq"] = self.last_acked_seq
        return proof

