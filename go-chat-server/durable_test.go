package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDurableRestartPagingAndFailure(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	store, err := openDurable(dsn)
	if err != nil {
		t.Fatal(err)
	}
	room := fmt.Sprintf("trip-test-%d", time.Now().UnixNano())
	original := Message{ID: "receipt", RoomID: room, UserID: "a", Type: "message", Content: "saved"}
	saved, duplicate, err := store.save(original)
	if err != nil || duplicate || !saved.Durable || saved.Sequence != 1 {
		t.Fatalf("save: %+v %v", saved, err)
	}
	store.db.Close()
	store, err = openDurable(dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	replay, duplicate, err := store.save(original)
	if err != nil || !duplicate || replay.Sequence != saved.Sequence {
		t.Fatalf("replay: %+v %v", replay, err)
	}
	changed := original
	changed.Content = "changed"
	if _, _, err = store.save(changed); err == nil {
		t.Fatal("accepted conflicting retry")
	}
	for i := 0; i < 210; i++ {
		m := original
		m.ID = fmt.Sprintf("m-%d", i)
		if _, _, err = store.save(m); err != nil {
			t.Fatal(err)
		}
	}
	var cursor int64
	count := 0
	for {
		page, err := store.page(room, "receipt", cursor, 37)
		if err != nil {
			t.Fatal(err)
		}
		count += len(page.Messages)
		if !page.HasMore {
			break
		}
		if page.NextCursor <= cursor {
			t.Fatal("cursor stalled")
		}
		cursor = page.NextCursor
	}
	if count != 211 {
		t.Fatalf("lost messages: %d", count)
	}
	page, err := store.page(room, "missing", 0, 37)
	if err != nil || !page.HistoryIncomplete {
		t.Fatal("missing cursor not reported")
	}
	store.db.Close()
	if _, _, err = store.save(Message{ID: "failed", RoomID: room, UserID: "a", Content: "fail"}); err == nil {
		t.Fatal("acknowledged failed store")
	}
}

func TestLegacyHistoryImport(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	store, err := openDurable(dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	directory := t.TempDir()
	room := fmt.Sprintf("trip-import-%d", time.Now().UnixNano())
	at := time.Date(2025, 1, 2, 3, 4, 5, 0, time.UTC)
	message := Message{ID: "old-message", Type: "message", RoomID: room, UserID: "a", Content: "historical", Timestamp: at}
	raw, _ := json.Marshal(message)
	if err = os.WriteFile(filepath.Join(directory, room+".jsonl"), append(raw, '\n'), 0600); err != nil {
		t.Fatal(err)
	}
	for i, expected := range []int{1, 0} {
		count, err := store.importHistory(directory)
		if err != nil || count != expected {
			t.Fatalf("run %d: %d %v", i, count, err)
		}
	}
	page, err := store.page(room, "", 0, 10)
	if err != nil || len(page.Messages) != 1 {
		t.Fatal(err)
	}
	var restored Message
	if err = json.Unmarshal(page.Messages[0], &restored); err != nil {
		t.Fatal(err)
	}
	if !restored.Timestamp.Equal(at) {
		t.Fatal("timestamp changed")
	}
}

func TestDurableFailureAndQueueBackpressure(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	store, err := openDurable(dsn)
	if err != nil {
		t.Fatal(err)
	}
	store.db.Close()
	hub := newHub()
	hub.durable = store
	go hub.run()
	go hub.persistLoop()
	defer hub.stop()
	client := registerTestClient(t, hub, "sender", "general", 8)
	receiveHubMessage(t, client, "join")
	sendToHub(t, hub, client, "failure", "will fail")
	failed := receiveHubMessage(t, client, "error")
	if failed.Durable || hub.persistFailures.Load() != 1 {
		t.Fatal("failed store produced successful acknowledgement")
	}
	// No persistence worker: simulate stalled storage and fill its bounded queue.
	stalled := newHub()
	stalled.durable = store
	go stalled.run()
	defer stalled.stop()
	waiting := registerTestClient(t, stalled, "waiting", "food", 8)
	receiveHubMessage(t, waiting, "join")
	for i := 0; i < 257; i++ {
		sendToHub(t, stalled, waiting, fmt.Sprintf("q-%d", i), "queued")
	}
	receiveHubMessage(t, waiting, "error")
	// The event loop remains available while storage is stalled.
	healthy := registerTestClient(t, stalled, "healthy", "general", 8)
	receiveHubMessage(t, healthy, "join")
}
