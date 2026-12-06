// Make-Before-Break Network Roaming & Sequence Deduplication Manager

import { FastResumeSigner, FastResumeProofPayload } from './fast_resume_signer';

export interface SequencedEvent<T = unknown> {
  seq: number;
  data: T;
}

export class RoamingManager {
  private signer: FastResumeSigner;
  private lastAckedSeq = 0;
  private seenSeqs = new Set<number>();
  private maxSeenHistory = 2048;
  private cleanupListeners: Array<() => void> = [];

  constructor(signer: FastResumeSigner, initialSeq = 0) {
    this.signer = signer;
    this.lastAckedSeq = initialSeq;
  }

  getLastAckedSeq(): number {
    return this.lastAckedSeq;
  }

  // Deduplicates replayed frames after a Make-Before-Break socket hot-swap.
  // Returns true if the event is new and should be delivered, false if duplicate.
  acceptSequencedEvent<T>(evt: SequencedEvent<T>): boolean {
    if (evt.seq <= this.lastAckedSeq || this.seenSeqs.has(evt.seq)) {
      return false;
    }
    this.seenSeqs.add(evt.seq);
    if (evt.seq === this.lastAckedSeq + 1 || evt.seq > this.lastAckedSeq) {
      this.lastAckedSeq = evt.seq;
    }
    if (this.seenSeqs.size > this.maxSeenHistory) {
      const oldest = this.seenSeqs.values().next().value;
      if (typeof oldest === 'number') {
        this.seenSeqs.delete(oldest);
      }
    }
    return true;
  }

  async buildHandoverResumePacket(): Promise<FastResumeProofPayload & { last_acked_seq: number }> {
    const proof = await this.signer.nextProof();
    return {
      ...proof,
      last_acked_seq: this.lastAckedSeq,
    };
  }

  attachNetworkListeners(onNetworkSwitch: () => void): () => void {
    const win = (globalThis as any).window;
    const nav = (globalThis as any).navigator;
    const handler = () => onNetworkSwitch();

    if (win?.addEventListener) {
      win.addEventListener('online', handler);
      this.cleanupListeners.push(() => win.removeEventListener('online', handler));
    }
    if (nav?.connection?.addEventListener) {
      nav.connection.addEventListener('change', handler);
      this.cleanupListeners.push(() => nav.connection.removeEventListener('change', handler));
    }

    return () => {
      for (const fn of this.cleanupListeners) fn();
      this.cleanupListeners = [];
    };
  }
}

