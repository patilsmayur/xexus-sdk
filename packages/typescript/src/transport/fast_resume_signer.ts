// Rolling Cryptographic 0-RTT Fast-Resume Signer (128-bit truncated HMAC-SHA256)

export interface FastResumeCredentials {
  sessionId: string;
  sessionSecretHex: string;
  reconnectCounter: number;
}

export interface FastResumeProofPayload {
  session_id: string;
  unix_time: number;
  counter: number;
  proof_hex: string;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function writeUint64BE(buf: Uint8Array, offset: number, value: number): void {
  const big = BigInt(value);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setBigUint64(offset, big, false);
}

export class FastResumeSigner {
  private sessionId: string;
  private secretBytes: Uint8Array;
  private counter: number;

  constructor(creds: FastResumeCredentials) {
    this.sessionId = creds.sessionId;
    this.secretBytes = hexToBytes(creds.sessionSecretHex);
    this.counter = creds.reconnectCounter || 0;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getCounter(): number {
    return this.counter;
  }

  async nextProof(unixTimeSec = Math.floor(Date.now() / 1000)): Promise<FastResumeProofPayload> {
    this.counter += 1;
    const step = Math.floor(unixTimeSec / 30);

    const enc = new TextEncoder();
    const sidBytes = enc.encode(this.sessionId.slice(0, 160));
    const msg = new Uint8Array(sidBytes.length + 16);
    msg.set(sidBytes, 0);
    writeUint64BE(msg, sidBytes.length, step);
    writeUint64BE(msg, sidBytes.length + 8, this.counter);

    const subtle = (globalThis as any).crypto?.subtle as SubtleCrypto | undefined;
    if (!subtle) {
      throw new Error('SubtleCrypto unavailable for HMAC-SHA256 signing');
    }

    const key = await subtle.importKey(
      'raw',
      this.secretBytes as BufferSource,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuf = await subtle.sign('HMAC', key, msg as BufferSource);
    const proof16 = new Uint8Array(sigBuf).slice(0, 16);

    return {
      session_id: this.sessionId,
      unix_time: unixTimeSec,
      counter: this.counter,
      proof_hex: bytesToHex(proof16),
    };
  }
}

