import { createHash } from "node:crypto";
import type Database from "better-sqlite3";

const SESSION_REVOCATION_TTL_MS = 31 * 24 * 60 * 60 * 1000;

function hashAccountId(accountId: string) {
  return createHash("sha256").update(accountId).digest("hex");
}

export function addAccountTombstone(db: Database.Database, accountId: string) {
  const expiresAt = new Date(Date.now() + SESSION_REVOCATION_TTL_MS).toISOString();
  db.prepare("INSERT OR REPLACE INTO deleted_account_tombstones(user_hash,expires_at) VALUES(?,?)")
    .run(hashAccountId(accountId), expiresAt);
}

export function isAccountTombstoned(db: Database.Database, accountId: string) {
  const userHash = hashAccountId(accountId);
  const row = db.prepare("SELECT expires_at FROM deleted_account_tombstones WHERE user_hash=?").get(userHash) as { expires_at: string } | undefined;
  if (!row) return false;
  if (row.expires_at <= new Date().toISOString()) {
    db.prepare("DELETE FROM deleted_account_tombstones WHERE user_hash=?").run(userHash);
    return false;
  }
  return true;
}

export function pruneAccountTombstones(db: Database.Database) {
  db.prepare("DELETE FROM deleted_account_tombstones WHERE expires_at <= ?").run(new Date().toISOString());
}

export function clearAccountTombstone(db: Database.Database, accountId: string) {
  db.prepare("DELETE FROM deleted_account_tombstones WHERE user_hash=?").run(hashAccountId(accountId));
}
