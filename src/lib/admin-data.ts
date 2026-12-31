import type Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import type { WebsiteFile, WebsiteProject } from "@/lib/web-builder/project";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  status: "active" | "suspended";
  createdAt: string;
  updatedAt: string;
  chats: number;
  messages: number;
  uploadedFiles: number;
  projects: number;
};

type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  chats: number;
  messages: number;
  projects: number;
};

function validStatus(status: string): "active" | "suspended" {
  return status === "suspended" ? "suspended" : "active";
}

export function redactSensitiveText(value: string) {
  let safe = value;
  for (const key of ["GEMINI_API_KEY", "AUTH_SECRET", "NEXTAUTH_SECRET", "AUTH_GOOGLE_SECRET", "AZURE_SPEECH_KEY"]) {
    const secret = process.env[key];
    if (secret) safe = safe.split(secret).join("[REDACTED_SECRET]");
  }
  return safe
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_API_KEY]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_ACCESS_KEY]")
    .replace(/\b(?:sk|rk)-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_API_KEY]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/((?:password|passwd|secret|api[_-]?key)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1[REDACTED_SECRET]");
}

function parseAttachments(raw: string): Array<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((attachment): attachment is Record<string, unknown> =>
      Boolean(attachment) && typeof attachment === "object" && !Array.isArray(attachment),
    );
  } catch (error) {
    console.error("Stored message attachments could not be parsed", error instanceof Error ? error.name : "UnknownError");
    return [];
  }
}

function mapUser(row: AdminUserRow, uploadedFiles: number): AdminUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    image: row.image,
    status: validStatus(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    chats: row.chats,
    messages: row.messages,
    uploadedFiles,
    projects: row.projects,
  };
}

function countAttachmentsForUsers(db: Database.Database, userIds: string[]) {
  const counts = new Map<string, number>();
  if (!userIds.length) return counts;
  const placeholders = userIds.map(() => "?").join(",");
  const rows = db.prepare(`
    SELECT user_id,SUM(CASE WHEN json_valid(attachments) THEN json_array_length(attachments) ELSE 0 END) AS count
    FROM messages WHERE user_id IN (${placeholders}) GROUP BY user_id
  `).all(...userIds) as Array<{ user_id: string; count: number | null }>;
  for (const row of rows) counts.set(row.user_id, row.count ?? 0);
  return counts;
}

export function getAdminStats(db: Database.Database) {
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE status='active' AND updated_at >= ?) AS activeUsers,
      (SELECT COUNT(*) FROM conversations) AS chats,
      (SELECT COUNT(*) FROM messages) AS messages,
      (SELECT COUNT(*) FROM website_projects) AS projects
  `).get(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()) as {
    users: number;
    activeUsers: number;
    chats: number;
    messages: number;
    projects: number;
  };
  const uploadedFiles = (db.prepare(`
    SELECT SUM(CASE WHEN json_valid(attachments) THEN json_array_length(attachments) ELSE 0 END) AS count
    FROM messages
  `).get() as { count: number | null }).count ?? 0;
  const libraryFiles = (db.prepare("SELECT COUNT(*) AS count FROM library_files").get() as { count: number }).count;
  return { ...totals, uploadedFiles: uploadedFiles + libraryFiles, activeWindowDays: 30 };
}

export function listAdminUsers(
  db: Database.Database,
  options: { query: string; status: string; from: string; to: string; activity: string; page: number },
) {
  const clauses = ["1=1"];
  const parameters: Array<string | number> = [];
  const query = options.query.trim();
  if (query) {
    clauses.push("(u.name LIKE ? OR u.email LIKE ?)");
    parameters.push(`%${query}%`, `%${query}%`);
  }
  if (options.status === "active" || options.status === "suspended") {
    clauses.push("u.status = ?");
    parameters.push(options.status);
  }
  if (options.from && /^\d{4}-\d{2}-\d{2}$/.test(options.from)) {
    clauses.push("u.created_at >= ?");
    parameters.push(`${options.from}T00:00:00.000Z`);
  }
  if (options.to && /^\d{4}-\d{2}-\d{2}$/.test(options.to)) {
    clauses.push("u.created_at <= ?");
    parameters.push(`${options.to}T23:59:59.999Z`);
  }
  if (/^(7|30|90)$/.test(options.activity)) {
    clauses.push("u.updated_at >= ?");
    parameters.push(new Date(Date.now() - Number(options.activity) * 24 * 60 * 60 * 1000).toISOString());
  } else if (options.activity === "inactive") {
    clauses.push("u.updated_at < ?");
    parameters.push(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
  }

  const where = clauses.join(" AND ");
  const total = (db.prepare(`SELECT COUNT(*) AS count FROM users u WHERE ${where}`).get(...parameters) as { count: number }).count;
  const limit = 50;
  const page = Math.max(1, Math.min(10_000, options.page));
  const rows = db.prepare(`
    SELECT u.id,u.name,u.email,u.image,u.status,u.created_at,u.updated_at,
      (SELECT COUNT(*) FROM conversations c WHERE c.user_id=u.id) AS chats,
      (SELECT COUNT(*) FROM messages m WHERE m.user_id=u.id) AS messages,
      (SELECT COUNT(*) FROM website_projects w WHERE w.user_id=u.id) AS projects
    FROM users u
    WHERE ${where}
    ORDER BY u.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...parameters, limit, (page - 1) * limit) as AdminUserRow[];
  const attachmentCounts = countAttachmentsForUsers(db, rows.map((row) => row.id));
  const libraryCounts = new Map<string, number>();
  if (rows.length) {
    const placeholders = rows.map(() => "?").join(",");
    const fileCounts = db.prepare(`SELECT user_id,COUNT(*) AS count FROM library_files WHERE user_id IN (${placeholders}) GROUP BY user_id`)
      .all(...rows.map((row) => row.id)) as Array<{ user_id: string; count: number }>;
    for (const file of fileCounts) libraryCounts.set(file.user_id, file.count);
  }
  return {
    users: rows.map((row) => mapUser(row, (attachmentCounts.get(row.id) ?? 0) + (libraryCounts.get(row.id) ?? 0))),
    total,
    page,
    pageSize: limit,
  };
}

export function getAdminUserDetails(db: Database.Database, userId: string) {
  const row = db.prepare("SELECT id,name,email,image,status,created_at,updated_at FROM users WHERE id=?").get(userId) as {
    id: string; name: string; email: string; image: string | null; status: string; created_at: string; updated_at: string;
  } | undefined;
  if (!row) return null;

  const conversationRows = db.prepare("SELECT id,title,mode,created_at,updated_at FROM conversations WHERE user_id=? ORDER BY updated_at DESC").all(userId) as Array<{
    id: string; title: string; mode: string; created_at: string; updated_at: string;
  }>;
  const messageRows = db.prepare("SELECT id,conversation_id,role,content,attachments,created_at FROM messages WHERE user_id=? ORDER BY created_at ASC").all(userId) as Array<{
    id: string; conversation_id: string; role: "user" | "assistant"; content: string; attachments: string; created_at: string;
  }>;
  const messagesByConversation = new Map<string, Array<{
    id: string; role: "user" | "assistant"; content: string; attachments: Array<Record<string, unknown>>; createdAt: string;
  }>>();
  for (const message of messageRows) {
    const list = messagesByConversation.get(message.conversation_id) ?? [];
    list.push({
      id: message.id,
      role: message.role,
      content: redactSensitiveText(message.content),
      attachments: parseAttachments(message.attachments).map((attachment) => ({
        ...attachment,
        ...(typeof attachment.name === "string" ? { name: redactSensitiveText(attachment.name) } : {}),
      })),
      createdAt: message.created_at,
    });
    messagesByConversation.set(message.conversation_id, list);
  }
  const projects = db.prepare("SELECT id,name,prompt,summary,files,created_at,updated_at FROM website_projects WHERE user_id=? ORDER BY updated_at DESC").all(userId) as Array<{
    id: string; name: string; prompt: string; summary: string; files: string; created_at: string; updated_at: string;
  }>;
  const libraryFiles = db.prepare("SELECT id,name,mime_type,size,created_at FROM library_files WHERE user_id=? ORDER BY created_at DESC").all(userId) as Array<{
    id: string; name: string; mime_type: string; size: number; created_at: string;
  }>;
  return {
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      image: row.image,
      status: validStatus(row.status),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    conversations: conversationRows.map((conversation) => ({
      id: conversation.id,
      title: redactSensitiveText(conversation.title),
      mode: conversation.mode,
      createdAt: conversation.created_at,
      updatedAt: conversation.updated_at,
      messages: messagesByConversation.get(conversation.id) ?? [],
    })),
    projects: projects.map((project): WebsiteProject => ({
      id: project.id,
      name: redactSensitiveText(project.name),
      prompt: redactSensitiveText(project.prompt),
      summary: redactSensitiveText(project.summary),
      files: (JSON.parse(project.files) as WebsiteFile[]).map((file) => ({
        path: redactSensitiveText(file.path),
        content: redactSensitiveText(file.content),
      })),
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    })),
    libraryFiles: libraryFiles.map((file) => ({
      id: file.id,
      name: redactSensitiveText(file.name),
      mimeType: file.mime_type,
      size: file.size,
      createdAt: file.created_at,
    })),
  };
}

export function getAdminUserIdentity(db: Database.Database, userId: string) {
  return db.prepare("SELECT id,email FROM users WHERE id=?").get(userId) as { id: string; email: string } | undefined;
}

export function setAdminUserStatus(
  db: Database.Database,
  input: { actorId: string; actorEmail: string; targetId: string; status: "active" | "suspended" },
) {
  return db.transaction(() => {
    const target = db.prepare("SELECT id,email FROM users WHERE id=?").get(input.targetId) as { id: string; email: string } | undefined;
    if (!target) return "not-found" as const;
    db.prepare("UPDATE users SET status=?,updated_at=? WHERE id=?").run(input.status, new Date().toISOString(), input.targetId);
    insertAuditEvent(db, {
      actorId: input.actorId,
      actorEmail: input.actorEmail,
      targetId: input.targetId,
      action: input.status === "suspended" ? "user_suspended" : "user_reactivated",
      detail: {},
    });
    return "updated" as const;
  })();
}

function addDeletionTombstone(db: Database.Database, accountId: string) {
  const hash = createHash("sha256").update(accountId).digest("hex");
  const expiresAt = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT OR REPLACE INTO deleted_account_tombstones(user_hash,expires_at) VALUES(?,?)").run(hash, expiresAt);
}

export function deleteAdminUser(
  db: Database.Database,
  input: { actorId: string; actorEmail: string; targetId: string },
) {
  return db.transaction(() => {
    const target = db.prepare("SELECT id FROM users WHERE id=?").get(input.targetId) as { id: string } | undefined;
    if (!target) return false;
    insertAuditEvent(db, {
      actorId: input.actorId,
      actorEmail: input.actorEmail,
      targetId: input.targetId,
      action: "user_data_deleted",
      detail: {},
    });
    addDeletionTombstone(db, input.targetId);
    db.prepare("DELETE FROM users WHERE id=?").run(input.targetId);
    return true;
  })();
}

export function recordAdminEvent(
  db: Database.Database,
  input: { actorId: string; actorEmail: string; targetId?: string; action: string; detail?: Record<string, unknown> },
) {
  insertAuditEvent(db, input);
}

export function recordSystemError(db: Database.Database, input: { path: string; errorName: string; message: string }) {
  db.prepare("INSERT INTO system_errors(id,path,error_name,message,created_at) VALUES(?,?,?,?,?)")
    .run(randomUUID(), input.path, input.errorName.slice(0, 100), redactSensitiveText(input.message).slice(0, 300), new Date().toISOString());
  pruneLogs(db);
}

function insertAuditEvent(
  db: Database.Database,
  input: { actorId: string; actorEmail: string; targetId?: string; action: string; detail?: Record<string, unknown> },
) {
  db.prepare("INSERT INTO admin_audit_events(id,actor_user_id,actor_email,target_user_id,action,detail,created_at) VALUES(?,?,?,?,?,?,?)")
    .run(randomUUID(), input.actorId, input.actorEmail, input.targetId ?? null, input.action, JSON.stringify(input.detail ?? {}), new Date().toISOString());
  pruneLogs(db);
}

function pruneLogs(db: Database.Database) {
  const configured = Number(process.env.OMNIA_ADMIN_LOG_RETENTION_DAYS ?? 180);
  const retentionDays = Number.isFinite(configured) ? Math.max(1, Math.min(3650, Math.floor(configured))) : 180;
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM admin_audit_events WHERE created_at < ?").run(cutoff);
  db.prepare("DELETE FROM system_errors WHERE created_at < ?").run(cutoff);
}

export function listAdminEvents(db: Database.Database, limit = 100) {
  pruneLogs(db);
  return db.prepare("SELECT id,actor_email,target_user_id,action,detail,created_at FROM admin_audit_events ORDER BY created_at DESC LIMIT ?")
    .all(Math.max(1, Math.min(200, limit))) as Array<{
      id: string; actor_email: string; target_user_id: string | null; action: string; detail: string; created_at: string;
    }>;
}

export function listSystemErrors(db: Database.Database, limit = 100) {
  pruneLogs(db);
  return db.prepare("SELECT id,path,error_name,message,created_at FROM system_errors ORDER BY created_at DESC LIMIT ?")
    .all(Math.max(1, Math.min(200, limit))) as Array<{
      id: string; path: string; error_name: string; message: string; created_at: string;
    }>;
}
