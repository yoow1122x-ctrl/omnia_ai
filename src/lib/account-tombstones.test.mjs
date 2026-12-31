import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import {
  addAccountTombstone,
  clearAccountTombstone,
  isAccountTombstoned,
  pruneAccountTombstones,
} from "./account-tombstones.ts";

test("tombstones block stale sessions, can be cleared on fresh sign-in, and expire", () => {
  const db = new Database(":memory:");
  db.exec("CREATE TABLE deleted_account_tombstones (user_hash TEXT PRIMARY KEY, expires_at TEXT)");
  try {
    addAccountTombstone(db, "google-subject");
    const stored = db.prepare("SELECT user_hash, expires_at FROM deleted_account_tombstones").get();
    assert.equal(stored.user_hash.length, 64);
    assert.notEqual(stored.user_hash, "google-subject");
    assert.equal(isAccountTombstoned(db, "google-subject"), true);

    clearAccountTombstone(db, "google-subject");
    assert.equal(isAccountTombstoned(db, "google-subject"), false);

    db.prepare("INSERT INTO deleted_account_tombstones VALUES (?, ?)").run("expired-hash", "2000-01-01T00:00:00.000Z");
    pruneAccountTombstones(db);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM deleted_account_tombstones").get().count, 0);
  } finally {
    db.close();
  }
});
