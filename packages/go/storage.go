// ==============================================================================
// XEXUS STORAGE CLIENT (xexus-client-go/storage.go)
// System: Xexus Storage Engine | Version: 2.0.0-Universal
// License: Proprietary & Strictly Confidential
// ==============================================================================

package xexus

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

type StorageCapabilities struct {
	Provider              string `json:"provider"`
	DirectUploadSupported bool   `json:"direct_upload_supported"`
	DirectUploadEnabled   bool   `json:"direct_upload_enabled"`
	MaxInbandBytes        int64  `json:"max_inband_bytes"`
	MaxDirectBytes        int64  `json:"max_direct_bytes"`
	MultipartSupported    bool   `json:"multipart_supported"`
}

type StorageReceipt struct {
	Status      string    `json:"status"`
	Path        string    `json:"path"`
	URL         string    `json:"url"`
	SizeBytes   int64     `json:"size_bytes"`
	MimeType    string    `json:"mime_type"`
	Provider    string    `json:"provider"`
	IsDirect    bool      `json:"is_direct"`
	CommittedAt time.Time `json:"committed_at"`
}

type StorageClient struct {
	edge *XexusEdge
}

func NewStorageClient(edge *XexusEdge) *StorageClient {
	return &StorageClient{edge: edge}
}

func (s *StorageClient) GetCapabilities(ctx context.Context) (StorageCapabilities, error) {
	res, err := s.edge.Call("storage/capabilities", map[string]any{})
	if err != nil {
		return StorageCapabilities{
			Provider:            "local_vault",
			DirectUploadSupported: false,
			MaxInbandBytes:      10485760,
			MaxDirectBytes:      10485760,
		}, nil
	}
	b, _ := json.Marshal(res)
	var caps StorageCapabilities
	_ = json.Unmarshal(b, &caps)
	return caps, nil
}

func (s *StorageClient) GetReadURL(ctx context.Context, path string) (string, error) {
	res, err := s.edge.Call("storage/read_ticket", map[string]any{"path": path})
	if err != nil {
		return "", err
	}
	if url, ok := res["url"].(string); ok {
		return url, nil
	}
	return fmt.Sprintf("%v", res), nil
}

func (s *StorageClient) Upload(ctx context.Context, path string, data []byte, mimeType string) (*StorageReceipt, error) {
	size := int64(len(data))

	// Step 1: Pre-upload client cutoff check for local vault limit (10MB)
	caps, _ := s.GetCapabilities(ctx)
	if !caps.DirectUploadSupported && size > caps.MaxInbandBytes {
		return nil, fmt.Errorf("[Xexus Storage] PAYLOAD_TOO_LARGE: File size (%d bytes) exceeds the 10MB in-band memory limit", size)
	}

	// Step 2: Acquire authorized upload ticket
	ticketRaw, err := s.edge.Call("storage/request_upload", map[string]any{
		"path":            path,
		"file_size_bytes": size,
		"mime_type":       mimeType,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to acquire upload ticket: %w", err)
	}

	uploadURL, _ := ticketRaw["upload_url"].(string)
	uploadMethod, _ := ticketRaw["upload_method"].(string)
	if uploadMethod == "" {
		uploadMethod = "PUT"
	}

	// Step 3: Direct-to-bucket upload
	req, err := http.NewRequestWithContext(ctx, uploadMethod, uploadURL, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", mimeType)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("direct upload failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("direct upload failed with status %d", resp.StatusCode)
	}

	// Step 4: Finalize upload with Xexus Core
	uploadID, _ := ticketRaw["upload_id"].(string)
	receiptRaw, err := s.edge.Call("storage/finalize_upload", map[string]any{
		"path":      path,
		"upload_id": uploadID,
		"size":      size,
		"mime_type": mimeType,
	})
	if err != nil {
		return nil, fmt.Errorf("upload finalization failed: %w", err)
	}

	b, _ := json.Marshal(receiptRaw)
	var receipt StorageReceipt
	_ = json.Unmarshal(b, &receipt)
	return &receipt, nil
}