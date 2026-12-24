# ==============================================================================
# XEXUS PYTHON SDK COMPREHENSIVE TEST SUITE
# ==============================================================================

import asyncio
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from xexus.edge.client import XexusEdge, _get_edge_pipe
from xexus.worker.worker import XexusMeshWorker, _get_mesh_pipe


def _safe_run(coro):
    """Executes a coroutine cleanly with zero loopback socket dependency."""
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value
    except Exception:
        raise


class TestXexusPythonSDK(unittest.TestCase):

    def test_01_zero_dependency_manifest(self):
        """Verify pyproject.toml has zero external dependencies."""
        pyproject_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '../pyproject.toml'))
        with open(pyproject_path, 'r', encoding='utf-8') as f:
            content = f.read()
        self.assertIn('dependencies = []', content)
        print("\n  [PASS] pyproject.toml has zero external dependencies.")

    def test_02_protocol_obfuscation(self):
        """Verify protocol link obfuscation via byte arrays."""
        default_pipe = _get_edge_pipe()
        self.assertEqual(default_pipe, "ws://localhost:8084/edge/ws")

        proprietary_pipe = _get_edge_pipe("xexus://us-east-1.edge")
        self.assertEqual(proprietary_pipe, "wss://us-east-1.edge/edge/ws")

        custom_pipe = _get_edge_pipe("xexus://gateway.internal:9000")
        self.assertEqual(custom_pipe, "wss://gateway.internal:9000/edge/ws")
        print("  [PASS] Dynamic byte-array link obfuscation verified.")

    def test_02b_hxp_fast_resume_and_roaming(self):
        """Verify 0-RTT FastResumeSigner & RoamingManager alignment with xexus-core."""
        from xexus.transport import FastResumeSigner, RoamingManager
        signer = FastResumeSigner("sess_py_01", "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff", 0)
        roaming = RoamingManager(signer)
        pkt = roaming.build_handover_resume_packet(1700000000)
        self.assertEqual(pkt["session_id"], "sess_py_01")
        self.assertEqual(pkt["counter"], 1)
        self.assertEqual(len(pkt["proof_hex"]), 32)
        self.assertTrue(roaming.accept_sequenced_event(1))
        self.assertFalse(roaming.accept_sequenced_event(1))

    def test_03_universal_22_intents_presence(self):
        """Verify that all universal matrix intents exist on XexusEdge."""
        schema_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../schema/matrix.json'))
        with open(schema_path, 'r', encoding='utf-8') as f:
            matrix_data = json.load(f)

        edge = XexusEdge()
        for intent in matrix_data.get('intents', []):
            if intent.get('targetRole') in ('both', 'edge'):
                intent_name = intent['name']
                self.assertTrue(
                    hasattr(edge, intent_name),
                    f"XexusEdge missing universal matrix intent method: {intent_name}"
                )
                self.assertTrue(callable(getattr(edge, intent_name)))
        print("  [PASS] All universal matrix intents implemented on XexusEdge.")

    def test_04_edge_execution_and_modifiers(self):
        """Test matrix execution with modifiers."""
        async def _run():
            edge = XexusEdge()
            receipt = await edge.call(
                "orders/checkout",
                {"item_id": "SKU-99", "amount": 4999},
                modifiers={"trx": True, "alert": "user_88", "safe": "token_abc"}
            )
            self.assertEqual(receipt["status"], "success")
            self.assertEqual(receipt["intent"], "call")
            self.assertEqual(receipt["path"], "orders/checkout")
            self.assertEqual(receipt["payload"]["item_id"], "SKU-99")
            self.assertEqual(receipt["payload"]["amount"], 4999)

        _safe_run(_run())
        print("  [PASS] Edge execution with modifier headers verified.")

    def test_05_mesh_worker_decorator_and_routing(self):
        """Test XexusMeshWorker @worker.handle decorator and handler execution."""
        worker = XexusMeshWorker(endpoint="localhost:4222", service_key="srv_master_key_99")
        handler_executed = False

        @worker.handle("orders/checkout")
        async def process_checkout(payload):
            nonlocal handler_executed
            handler_executed = True
            return {"status": "success", "processed": payload.get("item_id")}

        self.assertIn("orders/checkout", worker._handlers)

        async def _test_handler():
            res = await worker._handlers["orders/checkout"]({"item_id": "SKU-99"})
            self.assertEqual(res["status"], "success")
            self.assertEqual(res["processed"], "SKU-99")

        _safe_run(_test_handler())
        self.assertTrue(handler_executed)
        print("  [PASS] Mesh Worker @worker.handle decorator and execution verified.")

    def test_06_mesh_pipe_resolution(self):
        """Test mesh engine TCP host and port resolution."""
        host, port = _get_mesh_pipe("xexus://mesh.internal:4222")
        self.assertEqual(host, "mesh.internal")
        self.assertEqual(port, 4222)

        host_def, port_def = _get_mesh_pipe()
        self.assertEqual(host_def, "localhost")
        self.assertEqual(port_def, 4222)
        print("  [PASS] Mesh Engine host and port resolution verified.")

    def test_07_strict_typing_stubs(self):
        """Test presence of .pyi typing stub and PEP 561 py.typed marker."""
        pyi_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '../xexus/__init__.pyi'))
        typed_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '../xexus/py.typed'))
        self.assertTrue(os.path.exists(pyi_path), "Missing __init__.pyi typing stubs")
        self.assertTrue(os.path.exists(typed_path), "Missing py.typed marker")

        with open(pyi_path, 'r', encoding='utf-8') as f:
            pyi_code = f.read()
        self.assertIn('class XexusEdge:', pyi_code)
        self.assertIn('class XexusMeshWorker:', pyi_code)
        self.assertIn('def handle(', pyi_code)
        print("  [PASS] PEP 561 py.typed and .pyi strict typing verified.")

    def test_08_package_level_matrix_and_modifier_validation(self):
        """Test package-level matrix intent and modifier conflict/boundary validation."""
        from xexus.validation import validate_matrix_request, XexusValidationError

        edge = XexusEdge()

        # 1. Unknown Intent validation
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("invalid_intent_xyz")
        self.assertEqual(ctx.exception.code, "UNKNOWN_INTENT")

        # 2. Mutually exclusive @alert + @wake
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("create", {"alert": "device1", "wake": "device2"})
        self.assertEqual(ctx.exception.code, "CONFLICT_ALERT_WAKE")

        # 3. Mutually exclusive @latest + @queue
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("create", {"latest": True, "queue": True})
        self.assertEqual(ctx.exception.code, "CONFLICT_LATEST_QUEUE")

        # 4. Mutually exclusive @defer + @paginate / @projection
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("create", {"defer": True, "limit": 10})
        self.assertEqual(ctx.exception.code, "CONFLICT_DEFER_SYNC_PAYLOAD")

        # 5. Incompatible @trx on read-only intent
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("get", {"trx": True})
        self.assertEqual(ctx.exception.code, "INCOMPATIBLE_TRX_READONLY")

        # 6. Incompatible @sync on read-only intent
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("query", {"sync": True})
        self.assertEqual(ctx.exception.code, "INCOMPATIBLE_SYNC_READONLY")

        # 7. Boundary: negative @limit
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("get", {"limit": -5})
        self.assertEqual(ctx.exception.code, "INVALID_LIMIT")

        # 8. Boundary: negative @offset
        with self.assertRaises(XexusValidationError) as ctx:
            validate_matrix_request("get", {"offset": -1})
        self.assertEqual(ctx.exception.code, "INVALID_OFFSET")

        # 9. Verify XexusEdge.execute() enforces this directly at package level
        async def _test_edge_throws():
            with self.assertRaises(XexusValidationError):
                await edge.execute("get", "vault/records", {}, {"trx": True})
        _safe_run(_test_edge_throws())

        # 10. Valid combinations pass cleanly
        validate_matrix_request("create", {"safe": "token_1", "trx": True, "sync": True})
        validate_matrix_request("get", {"limit": 10, "offset": 5, "projection": "id,name"})
        print("  [PASS] All package-level matrix intent & modifier validation rules verified.")

    def test_09_backend_worker_fail_fast_validation(self):
        """Test backend worker fail-fast validation against VALIDATOR_MAP on @handle and emit()."""
        from xexus.validation import XexusModifierConflictError, VALIDATOR_MAP

        self.assertIn("intents", VALIDATOR_MAP)
        self.assertEqual(len(VALIDATOR_MAP["intents"]), 22)

        worker = XexusMeshWorker(endpoint="localhost:4222", service_key="test_key")

        # 1. @worker.handle rejects edge-scoped @cache synchronously at decoration time
        with self.assertRaises(XexusModifierConflictError) as ctx:
            @worker.handle("orders/cached_calc", modifiers={"cache": 60})
            def calc(payload):
                return payload
        self.assertEqual(ctx.exception.code, "SCOPE_VIOLATION_WORKER")

        # 2. @worker.handle rejects conflicting @alert + @wake synchronously at decoration time
        with self.assertRaises(XexusModifierConflictError) as ctx:
            @worker.handle("notifications/push", modifiers={"alert": "tok1", "wake": "tok2"})
            def push(payload):
                return payload
        self.assertEqual(ctx.exception.code, "CONFLICT_ALERT_WAKE")

        # 3. worker.emit rejects conflicting @defer + limit
        async def _test_emit_conflict():
            await worker.emit("events/async", {"data": 1}, modifiers={"defer": True, "limit": 10})
        with self.assertRaises(XexusModifierConflictError) as ctx:
            _safe_run(_test_emit_conflict())
        self.assertEqual(ctx.exception.code, "CONFLICT_DEFER_SYNC_PAYLOAD")

        # 4. worker.emit rejects edge-scoped @queue
        async def _test_emit_scope():
            await worker.emit("events/queued", {"data": 1}, modifiers={"queue": True})
        with self.assertRaises(XexusModifierConflictError) as ctx:
            _safe_run(_test_emit_scope())
        self.assertEqual(ctx.exception.code, "SCOPE_VIOLATION_WORKER")

        # 5. Valid worker handle passes cleanly
        @worker.handle("orders/valid_trx", modifiers={"trx": True, "sync": True})
        def valid_handler(payload):
            return {"status": "ok"}
        self.assertIn("orders/valid_trx", worker._handlers)
        print("  [PASS] Backend worker fail-fast validation verified across @handle and emit().")


if __name__ == '__main__':
    unittest.main()

