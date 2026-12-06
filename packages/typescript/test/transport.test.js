const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  WebCryptoIdentity,
  FastResumeSigner,
  DualLaneClient,
  RoamingManager,
  CONTROL_LANE_THRESHOLD_BYTES,
} = require('../dist/index.js');

test('WebCryptoIdentity generates non-extractable ECDSA P-256 keypair and signs challenge', async () => {
  const id = new WebCryptoIdentity();
  const pair = await id.getOrCreateKeyPair();
  assert.equal(pair.privateKey.extractable, false);

  const jwk = await id.exportPublicKeyJWK();
  assert.equal(jwk.kty, 'EC');
  assert.equal(jwk.crv, 'P-256');

  const sig = await id.signChallenge(new Uint8Array([1, 2, 3, 4]));
  assert.ok(sig.length > 0);
});

test('FastResumeSigner produces 128-bit HMAC-SHA256 proof matching Go VerifyFastResume layout', async () => {
  const secretHex = crypto.randomBytes(32).toString('hex');
  const sessionId = 'xsess_e2e_test_123';
  const signer = new FastResumeSigner({
    sessionId,
    sessionSecretHex: secretHex,
    reconnectCounter: 0,
  });

  const unixTime = 1764650000;
  const proof = await signer.nextProof(unixTime);
  assert.equal(proof.session_id, sessionId);
  assert.equal(proof.counter, 1);
  assert.equal(proof.proof_hex.length, 32); // 16 bytes = 32 hex chars

  // Independently verify using Node crypto HMAC-SHA256
  const step = Math.floor(unixTime / 30);
  const sidBuf = Buffer.from(sessionId, 'utf8');
  const msg = Buffer.alloc(sidBuf.length + 16);
  sidBuf.copy(msg, 0);
  msg.writeBigUInt64BE(BigInt(step), sidBuf.length);
  msg.writeBigUInt64BE(BigInt(1), sidBuf.length + 8);
  const expected = crypto
    .createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(msg)
    .digest()
    .subarray(0, 16)
    .toString('hex');

  assert.equal(proof.proof_hex, expected);
});

test('DualLaneClient routes <4KB to control lane and >=4KB to on-demand bulk lane', async () => {
  const sent = { control: [], bulk: [] };
  const client = new DualLaneClient(async (lane) => ({
    readyState: 1,
    send(data) {
      sent[lane].push(data);
    },
    close() {},
  }));

  const lane1 = await client.send(JSON.stringify({ intent: 'auth', ok: true }));
  assert.equal(lane1, 'control');
  assert.equal(client.hasActiveBulkLane(), false);

  const bigPayload = 'x'.repeat(CONTROL_LANE_THRESHOLD_BYTES + 128);
  const lane2 = await client.send(bigPayload);
  assert.equal(lane2, 'bulk');
  assert.equal(client.hasActiveBulkLane(), true);
  assert.equal(sent.control.length, 1);
  assert.equal(sent.bulk.length, 1);

  client.closeAll();
});

test('RoamingManager tracks LastAckedSeq and deduplicates replayed frames', async () => {
  const signer = new FastResumeSigner({
    sessionId: 'xsess_roam_ts',
    sessionSecretHex: crypto.randomBytes(32).toString('hex'),
    reconnectCounter: 2,
  });
  const mgr = new RoamingManager(signer, 0);

  assert.equal(mgr.acceptSequencedEvent({ seq: 1, data: 'a' }), true);
  assert.equal(mgr.acceptSequencedEvent({ seq: 1, data: 'a' }), false); // duplicate
  assert.equal(mgr.acceptSequencedEvent({ seq: 2, data: 'b' }), true);
  assert.equal(mgr.getLastAckedSeq(), 2);

  const resumePkt = await mgr.buildHandoverResumePacket();
  assert.equal(resumePkt.last_acked_seq, 2);
  assert.equal(resumePkt.counter, 3);
});

