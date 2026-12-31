import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import { saveConversationRecord, saveConversationRecords } from "./conversation-store.ts";

function createConversation(id, title, content, flags = {}) {
  const timestamp = "2026-12-28T00:00:00.000Z";
  return {
    id,
    title,
    mode: "general",
    messages: [{ id: `${id}-message`, role: "user", content, attachments: [], createdAt: timestamp }],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...flags,
  };
}

function createDatabase() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE conversations (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, mode TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE messages (
      id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL,
      content TEXT NOT NULL, attachments TEXT NOT NULL, created_at TEXT NOT NULL
    );
  `);
  return db;
}

test("conversation flags persist and are not cleared by older-shaped updates", () => {
  const db = createDatabase();
  try {
    assert.equal(saveConversationRecord(db, "user-a", createConversation("chat-a", "Pinned", "first", { pinned: true, favorite: true })), true);
    assert.equal(saveConversationRecord(db, "user-a", createConversation("chat-a", "Updated", "second")), true);
    const row = db.prepare("SELECT title,pinned,favorite FROM conversations WHERE id='chat-a'").get();
    assert.deepEqual(row, { title: "Updated", pinned: 1, favorite: 1 });
  } finally {
    db.close();
  }
});

test("conversation writes reject another owner's IDs and roll back a batch on conflict", () => {
  const db = createDatabase();
  try {
    saveConversationRecord(db, "user-a", createConversation("chat-a", "Private title", "private content"));
    assert.equal(saveConversationRecord(db, "user-b", createConversation("chat-a", "Changed title", "changed content")), false);
    assert.equal(saveConversationRecords(db, "user-b", [
      createConversation("chat-new", "Must roll back", "new content"),
      createConversation("chat-a", "Still private", "still changed"),
    ]), false);
    assert.equal(db.prepare("SELECT title FROM conversations WHERE id='chat-a'").get().title, "Private title");
    assert.equal(db.prepare("SELECT content FROM messages WHERE conversation_id='chat-a'").get().content, "private content");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM conversations WHERE id='chat-new'").get().count, 0);
  } finally {
    db.close();
  }
});
