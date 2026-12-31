import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  deleteAdminUser,
  getAdminStats,
  getAdminUserDetails,
  listAdminUsers,
  recordAdminEvent,
  redactSensitiveText,
  setAdminUserStatus,
} from "./admin-data.ts";

function createTestDatabase() {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, email TEXT, image TEXT, status TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE conversations (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, mode TEXT, created_at TEXT, updated_at TEXT, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE messages (id TEXT PRIMARY KEY, user_id TEXT, conversation_id TEXT, role TEXT, content TEXT, attachments TEXT, created_at TEXT, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE);
    CREATE TABLE website_projects (id TEXT PRIMARY KEY, user_id TEXT, name TEXT, prompt TEXT, summary TEXT, files TEXT, created_at TEXT, updated_at TEXT, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE library_files (id TEXT PRIMARY KEY, user_id TEXT, name TEXT, mime_type TEXT, size INTEGER, content BLOB, created_at TEXT, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE admin_audit_events (id TEXT PRIMARY KEY, actor_user_id TEXT, actor_email TEXT, target_user_id TEXT, action TEXT, detail TEXT, created_at TEXT);
    CREATE TABLE system_errors (id TEXT PRIMARY KEY, path TEXT, error_name TEXT, message TEXT, created_at TEXT);
    CREATE TABLE deleted_account_tombstones (user_hash TEXT PRIMARY KEY, expires_at TEXT);
    INSERT INTO users VALUES ('u-a','A','a@example.test',NULL,'active','2026-01-01','2026-02-01');
    INSERT INTO users VALUES ('u-b','B','b@example.test',NULL,'active','2026-01-02','2026-02-02');
    INSERT INTO conversations VALUES ('c-a','u-a','A chat','general','2026-01-01','2026-01-01');
    INSERT INTO conversations VALUES ('c-b','u-b','B chat','general','2026-01-02','2026-01-02');
    INSERT INTO messages VALUES ('m-a','u-a','c-a','user','private A','[]','2026-01-01');
    INSERT INTO messages VALUES ('m-b','u-b','c-b','user','private B','[{"name":"photo.png","mimeType":"image/png","base64":"aGVsbG8="}]','2026-01-02');
    INSERT INTO website_projects VALUES ('p-a','u-a','A site','prompt','summary','[]','2026-01-01','2026-01-01');
    INSERT INTO website_projects VALUES ('p-b','u-b','B site','prompt','summary','[]','2026-01-02','2026-01-02');
    INSERT INTO library_files VALUES ('f-a','u-a','A private.txt','text/plain',1,X'41','2026-01-01');
    INSERT INTO library_files VALUES ('f-b','u-b','B private.txt','text/plain',1,X'42','2026-01-02');
  `);
  return db;
}

test("user detail and search queries remain scoped to the requested account", () => {
  const db = createTestDatabase();
  try {
    const detail = getAdminUserDetails(db, "u-b");
    assert.equal(detail.user.id, "u-b");
    assert.equal(detail.conversations.length, 1);
    assert.equal(detail.conversations[0].messages[0].content, "private B");
    assert.equal(detail.conversations[0].messages[0].attachments[0].name, "photo.png");
    assert.equal(detail.projects[0].id, "p-b");
    assert.deepEqual(detail.libraryFiles.map((file) => file.id), ["f-b"]);

    const filtered = listAdminUsers(db, { query: "b@example.test", status: "all", from: "", to: "", activity: "all", page: 1 });
    assert.deepEqual(filtered.users.map((user) => user.id), ["u-b"]);
    assert.equal(filtered.users[0].uploadedFiles, 2);
  } finally {
    db.close();
  }
});

test("dashboard counts use stored records and no synthetic rows", () => {
  const db = createTestDatabase();
  try {
    const stats = getAdminStats(db);
    assert.equal(stats.users, 2);
    assert.equal(stats.chats, 2);
    assert.equal(stats.messages, 2);
    assert.equal(stats.uploadedFiles, 3);
    assert.equal(stats.projects, 2);
  } finally {
    db.close();
  }
});

test("status changes and deletion affect only the targeted account and record audit events", () => {
  const db = createTestDatabase();
  try {
    assert.equal(setAdminUserStatus(db, { actorId: "admin", actorEmail: "admin@example.test", targetId: "u-b", status: "suspended" }), "updated");
    assert.equal(db.prepare("SELECT status FROM users WHERE id='u-a'").get().status, "active");
    assert.equal(db.prepare("SELECT status FROM users WHERE id='u-b'").get().status, "suspended");
    recordAdminEvent(db, { actorId: "admin", actorEmail: "admin@example.test", targetId: "u-b", action: "viewed_user_content" });
    assert.equal(deleteAdminUser(db, { actorId: "admin", actorEmail: "admin@example.test", targetId: "u-b" }), true);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users").get().count, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM messages WHERE user_id='u-b'").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM website_projects WHERE user_id='u-b'").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM admin_audit_events WHERE target_user_id='u-b'").get().count, 3);
    const tombstone = db.prepare("SELECT user_hash,expires_at FROM deleted_account_tombstones").get();
    assert.equal(tombstone.user_hash.length, 64);
    assert.ok(Date.parse(tombstone.expires_at) > Date.now());
  } finally {
    db.close();
  }
});

test("admin-visible content and diagnostics redact configured and common secrets", () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "local-test-gemini-secret";
  try {
    const text = redactSensitiveText("key=local-test-gemini-secret; bearer Bearer abc123; token=eyJabcdefghijk.abcdefghijk.abcdefghijk");
    assert.doesNotMatch(text, /local-test-gemini-secret|Bearer abc123|eyJabcdefghijk/);
    assert.match(text, /REDACTED_SECRET/);
    assert.match(text, /REDACTED_TOKEN/);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});
