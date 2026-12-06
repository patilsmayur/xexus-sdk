// Browser "Virtual mTLS" Identity: non-extractable ECDSA P-256 keypair persisted in IndexedDB

const DB_NAME = 'xexus_virtual_mtls';
const STORE_NAME = 'device_keys';
const KEY_ID = 'primary_ecdsa_p256';

function getSubtle(): SubtleCrypto {
  const c = (globalThis as any).crypto;
  if (!c?.subtle) {
    throw new Error('WebCrypto SubtleCrypto is unavailable in this runtime');
  }
  return c.subtle;
}

function openKeyDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb = (globalThis as any).indexedDB as IDBFactory | undefined;
    if (!idb) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadStoredKeyPair(): Promise<CryptoKeyPair | null> {
  try {
    const db = await openKeyDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY_ID);
      req.onsuccess = () => resolve((req.result as CryptoKeyPair) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveStoredKeyPair(pair: CryptoKeyPair): Promise<void> {
  try {
    const db = await openKeyDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(pair, KEY_ID);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Non-browser runtime without IndexedDB: keep keypair in memory for session lifetime
  }
}

export class WebCryptoIdentity {
  private keyPair: CryptoKeyPair | null = null;

  async getOrCreateKeyPair(): Promise<CryptoKeyPair> {
    if (this.keyPair) return this.keyPair;
    const existing = await loadStoredKeyPair();
    if (existing?.privateKey && existing?.publicKey) {
      this.keyPair = existing;
      return existing;
    }

    const subtle = getSubtle();
    const generated = await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false, // Non-extractable private key prevents XSS key exfiltration
      ['sign', 'verify']
    );
    this.keyPair = generated;
    await saveStoredKeyPair(generated);
    return generated;
  }

  async exportPublicKeyJWK(): Promise<JsonWebKey> {
    const pair = await this.getOrCreateKeyPair();
    return getSubtle().exportKey('jwk', pair.publicKey);
  }

  async signChallenge(challenge: Uint8Array): Promise<Uint8Array> {
    const pair = await this.getOrCreateKeyPair();
    const sig = await getSubtle().sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      challenge as BufferSource
    );
    return new Uint8Array(sig);
  }
}

