package xexus

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"strings"
	"time"
)

const (
	ControlLaneThresholdBytes = 4096
	BulkLaneIdleTimeoutMs     = 15000
)

// FastResumeProofPayload matches xexus-core HyperTCPGateway fast_resume wire packet.
type FastResumeProofPayload struct {
	SessionID string `json:"session_id"`
	UnixTime  int64  `json:"unix_time"`
	Counter   uint64 `json:"counter"`
	ProofHex  string `json:"proof_hex"`
}

// FastResumeSigner generates rolling 128-bit truncated HMAC-SHA256 0-RTT proofs.
type FastResumeSigner struct {
	sessionID   string
	secretBytes []byte
	counter     uint64
}

func NewFastResumeSigner(sessionID, sessionSecretHex string, reconnectCounter uint64) (*FastResumeSigner, error) {
	secret, err := hex.DecodeString(strings.TrimSpace(sessionSecretHex))
	if err != nil {
		return nil, err
	}
	return &FastResumeSigner{
		sessionID:   sessionID,
		secretBytes: secret,
		counter:     reconnectCounter,
	}, nil
}

func (s *FastResumeSigner) NextProof(unixTimeSec int64) FastResumeProofPayload {
	if unixTimeSec <= 0 {
		unixTimeSec = time.Now().Unix()
	}
	s.counter++
	step := uint64(unixTimeSec / 30)

	sid := s.sessionID
	if len(sid) > 160 {
		sid = sid[:160]
	}
	msg := make([]byte, len(sid)+16)
	copy(msg, sid)
	binary.BigEndian.PutUint64(msg[len(sid):], step)
	binary.BigEndian.PutUint64(msg[len(sid)+8:], s.counter)

	mac := hmac.New(sha256.New, s.secretBytes)
	mac.Write(msg)
	sum := mac.Sum(nil)

	return FastResumeProofPayload{
		SessionID: s.sessionID,
		UnixTime:  unixTimeSec,
		Counter:   s.counter,
		ProofHex:  hex.EncodeToString(sum[:16]),
	}
}

// RoamingManager handles sequence deduplication and Make-Before-Break handover packets.
type RoamingManager struct {
	signer        *FastResumeSigner
	lastAckedSeq  uint64
	seenSeqs      map[uint64]bool
	seenOrder     []uint64
	maxSeenWindow int
}

func NewRoamingManager(signer *FastResumeSigner, initialSeq uint64) *RoamingManager {
	return &RoamingManager{
		signer:        signer,
		lastAckedSeq:  initialSeq,
		seenSeqs:      make(map[uint64]bool),
		maxSeenWindow: 2048,
	}
}

func (r *RoamingManager) AcceptSequencedEvent(seq uint64) bool {
	if seq <= r.lastAckedSeq || r.seenSeqs[seq] {
		return false
	}
	r.seenSeqs[seq] = true
	r.seenOrder = append(r.seenOrder, seq)
	if seq > r.lastAckedSeq {
		r.lastAckedSeq = seq
	}
	if len(r.seenSeqs) > r.maxSeenWindow {
		oldest := r.seenOrder[0]
		r.seenOrder = r.seenOrder[1:]
		delete(r.seenSeqs, oldest)
	}
	return true
}

func (r *RoamingManager) BuildHandoverResumePacket(unixTimeSec int64) map[string]any {
	p := r.signer.NextProof(unixTimeSec)
	return map[string]any{
		"session_id":     p.SessionID,
		"unix_time":      p.UnixTime,
		"counter":        p.Counter,
		"proof_hex":      p.ProofHex,
		"last_acked_seq": r.lastAckedSeq,
	}
}

