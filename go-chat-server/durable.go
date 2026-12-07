package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	_ "github.com/lib/pq"
	"os"
	"path/filepath"
	"reflect"
	"time"
)

type durableStore struct{ db *sql.DB }
type persistedMessage struct {
	incoming  incomingMessage
	message   Message
	duplicate bool
	err       error
}

func openDurable(dsn string) (*durableStore, error) {
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(8)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_, err = db.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS chat_rooms(room_id text PRIMARY KEY, seq bigint NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS chat_messages(room_id text NOT NULL, seq bigint NOT NULL, sender_id text NOT NULL, message_id text NOT NULL, value jsonb NOT NULL,
 PRIMARY KEY(room_id,seq), UNIQUE(room_id,sender_id,message_id));`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &durableStore{db}, nil
}

// The room row lock is held through commit. A cursor cannot overtake an uncommitted message.
func (s *durableStore) save(message Message) (Message, bool, error) {
	return s.saveAt(message, time.Now())
}

func (s *durableStore) saveAt(message Message, at time.Time) (Message, bool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return message, false, err
	}
	defer tx.Rollback()
	_, err = tx.ExecContext(ctx, "INSERT INTO chat_rooms(room_id) VALUES($1) ON CONFLICT DO NOTHING", message.RoomID)
	if err != nil {
		return message, false, err
	}
	var seq int64
	err = tx.QueryRowContext(ctx, "SELECT seq FROM chat_rooms WHERE room_id=$1 FOR UPDATE", message.RoomID).Scan(&seq)
	if err != nil {
		return message, false, err
	}
	var raw []byte
	err = tx.QueryRowContext(ctx, "SELECT value FROM chat_messages WHERE room_id=$1 AND sender_id=$2 AND message_id=$3", message.RoomID, message.UserID, message.ID).Scan(&raw)
	if err == nil {
		var old Message
		if err = json.Unmarshal(raw, &old); err != nil {
			return message, false, err
		}
		if old.Content != message.Content || !reflect.DeepEqual(old.ReplyTo, message.ReplyTo) || !reflect.DeepEqual(old.Mentions, message.Mentions) {
			return message, false, errors.New("idempotency conflict")
		}
		return old, true, tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return message, false, err
	}
	seq++
	message.Sequence = seq
	message.Durable = true
	message.Timestamp = at
	raw, err = json.Marshal(message)
	if err != nil {
		return message, false, err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO chat_messages VALUES($1,$2,$3,$4,$5)", message.RoomID, seq, message.UserID, message.ID, raw)
	if err != nil {
		return message, false, err
	}
	_, err = tx.ExecContext(ctx, "UPDATE chat_rooms SET seq=$2 WHERE room_id=$1", message.RoomID, seq)
	if err != nil {
		return message, false, err
	}
	return message, false, tx.Commit()
}

// Run only with the old service stopped. Idempotency makes interrupted imports resumable.
func (s *durableStore) importHistory(directory string) (int, error) {
	entries, err := os.ReadDir(directory)
	if err != nil {
		return 0, err
	}
	count := 0
	for _, entry := range entries {
		if entry.IsDir() || filepath.Ext(entry.Name()) != ".jsonl" {
			continue
		}
		room := entry.Name()[:len(entry.Name())-6]
		if !validRoomID(room) {
			continue
		}
		file, err := os.Open(filepath.Join(directory, entry.Name()))
		if err != nil {
			return count, err
		}
		scanner := bufio.NewScanner(file)
		scanner.Buffer(make([]byte, 4096), 2<<20)
		for scanner.Scan() {
			var message Message
			if err = json.Unmarshal(scanner.Bytes(), &message); err != nil {
				file.Close()
				return count, err
			}
			if message.Type != "message" {
				continue
			}
			if message.RoomID != room || !validMessageID.MatchString(message.ID) || message.Timestamp.IsZero() {
				file.Close()
				return count, errors.New("invalid legacy message")
			}
			_, duplicate, err := s.saveAt(message, message.Timestamp)
			if err != nil {
				file.Close()
				return count, err
			}
			if !duplicate {
				count++
			}
		}
		err = scanner.Err()
		file.Close()
		if err != nil {
			return count, err
		}
	}
	return count, nil
}

func (s *durableStore) page(room, afterID string, cursor int64, limit int) (historyResponse, error) {
	result := historyResponse{RoomID: room, Messages: []json.RawMessage{}}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if cursor == 0 && afterID != "" {
		// Legacy IDs can collide across senders. Start before the earliest matching ID to avoid gaps.
		var found sql.NullInt64
		if err := s.db.QueryRowContext(ctx, "SELECT min(seq) FROM chat_messages WHERE room_id=$1 AND message_id=$2", room, afterID).Scan(&found); err != nil {
			return result, err
		}
		if !found.Valid {
			result.HistoryIncomplete = true
		} else {
			cursor = found.Int64 - 1
		}
	}
	var rows *sql.Rows
	var err error
	if cursor == 0 && afterID == "" {
		rows, err = s.db.QueryContext(ctx, "SELECT seq,value FROM (SELECT seq,value FROM chat_messages WHERE room_id=$1 ORDER BY seq DESC LIMIT $2) recent ORDER BY seq", room, limit)
	} else {
		rows, err = s.db.QueryContext(ctx, "SELECT seq,value FROM chat_messages WHERE room_id=$1 AND seq>$2 ORDER BY seq LIMIT $3", room, cursor, limit+1)
	}
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var seq int64
		var raw []byte
		if err = rows.Scan(&seq, &raw); err != nil {
			return result, err
		}
		if len(result.Messages) == limit {
			result.HasMore = true
			break
		}
		result.Messages = append(result.Messages, json.RawMessage(raw))
		result.NextCursor = seq
	}
	return result, rows.Err()
}

func (h *Hub) persistLoop() {
	for {
		select {
		case <-h.done:
			return
		case incoming := <-h.persist:
			message, duplicate, err := h.durable.save(incoming.message)
			select {
			case h.persisted <- persistedMessage{incoming, message, duplicate, err}:
			case <-h.done:
				return
			}
		}
	}
}
