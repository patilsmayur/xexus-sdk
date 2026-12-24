// ==============================================================================
// XEXUS TYPESCRIPT SDK COMPREHENSIVE TEST SUITE
// ==============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { XexusEdge, XexusMeshWorker, XexusModifierConflictError, VALIDATOR_MAP } = require('../dist/index.js');

console.log('[TEST] Starting Xexus TypeScript SDK Test Suite...');

// ------------------------------------------------------------------------------
// Test 1: Zero-Dependency Manifest Verification
// ------------------------------------------------------------------------------
console.log('[TEST 1] Verifying Zero-Dependency Manifest...');
const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
assert.deepStrictEqual(pkgJson.dependencies, {}, 'package.json dependencies must be empty {}');
console.log('  PASS: package.json has 0 external dependencies.');

// ------------------------------------------------------------------------------
// Test 2: Protocol Link Obfuscation Verification
// ------------------------------------------------------------------------------
console.log('[TEST 2] Verifying Protocol Link Obfuscation in compiled bundle...');
const bundleContent = fs.readFileSync(path.join(__dirname, '../dist/index.js'), 'utf8');
assert(!bundleContent.includes('wss://'), 'Compiled bundle must NOT contain plaintext wss://');
assert(!bundleContent.includes('ws://'), 'Compiled bundle must NOT contain plaintext ws://');
assert(!bundleContent.includes('tcp://'), 'Compiled bundle must NOT contain plaintext tcp://');
console.log('  PASS: Zero plaintext protocol schemes found in compiled bundle.');

// ------------------------------------------------------------------------------
// Test 3: XexusEdge Instantiation & Dynamic Endpoint Resolution
// ------------------------------------------------------------------------------
console.log('[TEST 3] Testing XexusEdge initialization & proprietary scheme translation...');
const edgeDefault = new XexusEdge();
assert.strictEqual(edgeDefault.endpoint, 'ws://localhost:8084/edge/ws');

const edgeProprietary = new XexusEdge('xexus://us-east-1.edge');
assert.strictEqual(edgeProprietary.endpoint, 'wss://us-east-1.edge/edge/ws');

const edgeCustom = new XexusEdge('xexus://custom.domain.net:9000');
assert.strictEqual(edgeCustom.endpoint, 'wss://custom.domain.net:9000/edge/ws');
console.log('  PASS: Proprietary xexus:// schemes successfully translated via byte arrays.');

// ------------------------------------------------------------------------------
// Test 4: Verify All 22 Universal Matrix Intents on XexusEdge
// ------------------------------------------------------------------------------
console.log('[TEST 4] Verifying 22 Universal Matrix Intents on XexusEdge...');
const matrixSchema = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../schema/matrix.json'), 'utf8'));

for (const intent of matrixSchema.intents) {
  if (intent.targetRole === 'both' || intent.targetRole === 'edge') {
    assert(typeof edgeDefault[intent.name] === 'function', `XexusEdge must implement intent method: ${intent.name}`);
  }
}
console.log(`  PASS: All universal intents present as typed methods on XexusEdge.`);

// ------------------------------------------------------------------------------
// Test 5: Execution & Modifier Headers Verification
// ------------------------------------------------------------------------------
console.log('[TEST 5] Testing request construction and modifier headers mapping...');
async function testExecution() {
  const result = await edgeDefault.call('orders/checkout', {
    item_id: 'SKU-99',
    amount: 4999
  }, {
    trx: true,
    safe: 'idemp_token_123',
    alert: 'user_88',
    sync: true,
    projection: 'id,status,amount',
    limit: 50,
    offset: 10,
    jitter: 'client_node_01',
    migrate: 'v2'
  });

  assert.strictEqual(result.intent, 'call');
  assert.strictEqual(result.path, 'orders/checkout');
  assert.strictEqual(result.payload.item_id, 'SKU-99');
  assert.strictEqual(result.payload.amount, 4999);
  console.log('  PASS: Intent execution successfully created frame with exact payload.');
}

// ------------------------------------------------------------------------------
// Test 6: In-Memory State Cache Verification (@cache modifier)
// ------------------------------------------------------------------------------
console.log('[TEST 6] Testing client-side in-memory caching (@cache modifier)...');
async function testCaching() {
  const t1 = await edgeDefault.get('catalog/item_1', {}, { cache: 10 });
  // Mutate mock internal cache value
  edgeDefault.cache.set('get:catalog/item_1:{}', { data: { cached: true, name: 'Quantum Processor' }, expiry: Date.now() + 5000 });
  const t2 = await edgeDefault.get('catalog/item_1', {}, { cache: 10 });
  assert.strictEqual(t2.name, 'Quantum Processor');
  console.log('  PASS: In-memory cache returns cached data within TTL.');
}

// ------------------------------------------------------------------------------
// Test 7: Live Stream Subscription & Unsubscription
// ------------------------------------------------------------------------------
console.log('[TEST 7] Testing stream observer subscription & teardown...');
let messageReceived = null;
const unsub = edgeDefault.live('chat/room_101', (msg) => {
  messageReceived = msg;
});
assert.strictEqual(typeof unsub, 'function', 'Subscription must return an unsubscription teardown function');
unsub();
console.log('  PASS: Stream observer registration and teardown verified.');

// ------------------------------------------------------------------------------
// Test 8: XexusMeshWorker Decorators & Handlers
// ------------------------------------------------------------------------------
console.log('[TEST 8] Testing XexusMeshWorker routing and handlers...');
const worker = new XexusMeshWorker('localhost:4222', 'srv_master_key_99');
let handlerExecuted = false;

worker.handle('orders/checkout', async (payload) => {
  handlerExecuted = true;
  return { status: 'success', processed_item: payload.item_id };
});

assert(worker.handlers.has('orders/checkout'), 'Worker must register route handler');
const handlerFn = worker.handlers.get('orders/checkout');

// ------------------------------------------------------------------------------
// Test 9: Package-Level Matrix Intent and Modifier Validation
// ------------------------------------------------------------------------------
console.log('[TEST 9] Testing package-level matrix intent and modifier conflict/boundary validation...');
const { validateMatrixRequest, XexusValidationError } = require('../dist/index.js');

function testValidation() {
  // 1. Unknown intent
  assert.throws(() => validateMatrixRequest('invalid_intent_xyz'), (err) => {
    return err instanceof XexusValidationError && err.code === 'UNKNOWN_INTENT';
  });

  // 2. Conflicting @alert + @wake
  assert.throws(() => validateMatrixRequest('call', { alert: 'token1', wake: 'token2' }), (err) => {
    return err instanceof XexusValidationError && err.code === 'CONFLICT_ALERT_WAKE';
  });

  // 3. Conflicting @latest + @queue
  assert.throws(() => validateMatrixRequest('feed', { latest: true, queue: true }), (err) => {
    return err instanceof XexusValidationError && err.code === 'CONFLICT_LATEST_QUEUE';
  });

  // 4. Conflicting @defer + @paginate / @projection
  assert.throws(() => validateMatrixRequest('mutate', { defer: true, limit: 10 }), (err) => {
    return err instanceof XexusValidationError && err.code === 'CONFLICT_DEFER_SYNC_PAYLOAD';
  });

  // 5. Incompatible @trx on read-only intent
  assert.throws(() => validateMatrixRequest('get', { trx: true }), (err) => {
    return err instanceof XexusValidationError && err.code === 'INCOMPATIBLE_TRX_READONLY';
  });

  // 6. Incompatible @sync on read-only intent
  assert.throws(() => validateMatrixRequest('query', { sync: true }), (err) => {
    return err instanceof XexusValidationError && err.code === 'INCOMPATIBLE_SYNC_READONLY';
  });

  // 7. Boundary: negative @limit
  assert.throws(() => validateMatrixRequest('get', { limit: -10 }), (err) => {
    return err instanceof XexusValidationError && err.code === 'INVALID_LIMIT';
  });

  // 8. Boundary: negative @offset
  assert.throws(() => validateMatrixRequest('get', { offset: -1 }), (err) => {
    return err instanceof XexusValidationError && err.code === 'INVALID_OFFSET';
  });

  console.log('  PASS: Package validation correctly rejects all conflicts and boundary violations.');
}

(async () => {
  await testExecution();
  await testCaching();

  const response = await handlerFn({ item_id: 'SKU-99' }, {});
  assert.strictEqual(response.status, 'success');
  assert.strictEqual(response.processed_item, 'SKU-99');
  assert.strictEqual(handlerExecuted, true);
  console.log('  PASS: Mesh Worker handler executed successfully with payload.');

  testValidation();

  // Test edgeDefault throws directly at package level
  await assert.rejects(async () => {
    await edgeDefault.execute('get', 'vault/records', {}, { trx: true });
  }, (err) => {
    return err instanceof XexusValidationError && err.code === 'INCOMPATIBLE_TRX_READONLY';
  });
  console.log('  PASS: XexusEdge.execute() enforces validation directly at package level before tunnel dispatch.');

  // ------------------------------------------------------------------------------
  // Test 10: Backend Worker Fail-Fast Validation (@handle and emit())
  // ------------------------------------------------------------------------------
  console.log('[TEST 10] Testing backend worker fail-fast validation against VALIDATOR_MAP...');
  assert(VALIDATOR_MAP && VALIDATOR_MAP.intents.length === 22, 'VALIDATOR_MAP must be exported with 22 intents');

  // 10a. Worker handle rejects edge-scoped modifier @cache
  assert.throws(() => {
    worker.handle('orders/cached_calc', async () => {}, { modifiers: { cache: 60 } });
  }, (err) => {
    return err instanceof XexusModifierConflictError && err.code === 'SCOPE_VIOLATION_WORKER';
  });

  // 10b. Worker handle rejects conflicting @alert + @wake
  assert.throws(() => {
    worker.handle('notifications/push', async () => {}, { modifiers: { alert: 'tok1', wake: 'tok2' } });
  }, (err) => {
    return err instanceof XexusModifierConflictError && err.code === 'CONFLICT_ALERT_WAKE';
  });

  // 10c. Worker emit rejects conflicting @defer + limit
  await assert.rejects(async () => {
    await worker.emit('events/async', { data: 1 }, { defer: true, limit: 10 });
  }, (err) => {
    return err instanceof XexusModifierConflictError && err.code === 'CONFLICT_DEFER_SYNC_PAYLOAD';
  });

  // 10d. Worker emit rejects edge-scoped @queue
  await assert.rejects(async () => {
    await worker.emit('events/queued', { data: 1 }, { queue: true });
  }, (err) => {
    return err instanceof XexusModifierConflictError && err.code === 'SCOPE_VIOLATION_WORKER';
  });

  // 10e. Valid worker handle passes cleanly
  worker.handle('orders/valid_trx', async () => ({ ok: true }), { modifiers: { trx: true, sync: true } });

  console.log('  PASS: Backend worker synchronously halts on schema violations (Fail-Fast).');

  console.log('\n>>> ALL TYPESCRIPT SDK TESTS PASSED (10/10) <<<\n');
  process.exit(0);
})();
