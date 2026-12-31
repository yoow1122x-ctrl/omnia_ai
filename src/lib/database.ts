import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const dataDirectory = path.join(process.cwd(), ".data");
fs.mkdirSync(dataDirectory, { recursive: true });
const database = new Database(path.join(dataDirectory, "omnia.sqlite"));
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");

database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    image TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active'
  );
  CREATE TABLE IF NOT EXISTS settings (
    user_id TEXT PRIMARY KEY,
    memory_enabled INTEGER NOT NULL DEFAULT 1,
    language TEXT NOT NULL DEFAULT 'en',
    compact_responses INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL DEFAULT 'dark',
    notifications INTEGER NOT NULL DEFAULT 0,
    voice_profile TEXT NOT NULL DEFAULT 'nova',
    voice_name TEXT NOT NULL DEFAULT '',
    voice_rate REAL NOT NULL DEFAULT 1.0,
    voice_volume REAL NOT NULL DEFAULT 1.0,
    voice_muted INTEGER NOT NULL DEFAULT 0,
    voice_auto_play INTEGER NOT NULL DEFAULT 0,
    voice_auto_listen INTEGER NOT NULL DEFAULT 1,
    voice_sound_effects INTEGER NOT NULL DEFAULT 0,
    voice_microphone_device_id TEXT NOT NULL DEFAULT '',
    voice_speech_language TEXT NOT NULL DEFAULT 'auto',
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    mode TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user','assistant')),
    content TEXT NOT NULL,
    attachments TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    content TEXT NOT NULL,
    source_conversation_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS website_projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    summary TEXT NOT NULL,
    files TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS workspace_projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS library_files (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    content BLOB NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS workspace_project_files (
    project_id TEXT NOT NULL,
    file_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY(project_id,file_id),
    FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE CASCADE,
    FOREIGN KEY(file_id) REFERENCES library_files(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS research_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    question TEXT NOT NULL,
    summary TEXT NOT NULL,
    findings TEXT NOT NULL,
    sources TEXT NOT NULL,
    limitations TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS workspace_documents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    folder TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS data_analysis_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    file_id TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(file_id) REFERENCES library_files(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS presentation_decks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    theme TEXT NOT NULL,
    slides TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS automation_workflows (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    output_title TEXT NOT NULL,
    output_folder TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS automation_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workflow_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
    output_document_id TEXT,
    output_title TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    completed_at TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(workflow_id) REFERENCES automation_workflows(id) ON DELETE CASCADE,
    FOREIGN KEY(output_document_id) REFERENCES workspace_documents(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_website_projects_user ON website_projects(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_workspace_projects_user ON workspace_projects(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_library_files_user ON library_files(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_workspace_project_files_user ON workspace_project_files(user_id, project_id, added_at DESC);
  CREATE INDEX IF NOT EXISTS idx_research_runs_user ON research_runs(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_workspace_documents_user ON workspace_documents(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_data_analysis_runs_user ON data_analysis_runs(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_presentation_decks_user ON presentation_decks(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_automation_workflows_user ON automation_workflows(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_automation_runs_user ON automation_runs(user_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS idx_automation_runs_workflow ON automation_runs(workflow_id, started_at DESC);
  CREATE TABLE IF NOT EXISTS admin_audit_events (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    target_user_id TEXT,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS system_errors (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    error_name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS deleted_account_tombstones (
    user_hash TEXT PRIMARY KEY,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_events(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_admin_audit_target ON admin_audit_events(target_user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_system_errors_created ON system_errors(created_at DESC);
`);

const conversationColumns = new Set((database.pragma("table_info(conversations)") as Array<{ name: string }>).map((column) => column.name));
if (!conversationColumns.has("pinned")) database.exec("ALTER TABLE conversations ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0");
if (!conversationColumns.has("favorite")) database.exec("ALTER TABLE conversations ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0");

const userColumns = new Set((database.pragma("table_info(users)") as Array<{ name: string }>).map((column) => column.name));
if (!userColumns.has("status")) {
  database.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
}
database.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_status_created ON users(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_users_status_updated ON users(status, updated_at DESC);
`);

const settingsColumns = new Set((database.pragma("table_info(settings)") as Array<{ name: string }>).map((column) => column.name));
for (const [column, definition] of [
  ["voice_profile", "TEXT NOT NULL DEFAULT 'nova'"],
  ["voice_name", "TEXT NOT NULL DEFAULT ''"],
  ["voice_rate", "REAL NOT NULL DEFAULT 1.0"],
  ["voice_volume", "REAL NOT NULL DEFAULT 1.0"],
  ["voice_muted", "INTEGER NOT NULL DEFAULT 0"],
  ["voice_auto_play", "INTEGER NOT NULL DEFAULT 0"],
  ["voice_auto_listen", "INTEGER NOT NULL DEFAULT 1"],
  ["voice_sound_effects", "INTEGER NOT NULL DEFAULT 0"],
  ["voice_microphone_device_id", "TEXT NOT NULL DEFAULT ''"],
  ["voice_speech_language", "TEXT NOT NULL DEFAULT 'auto'"],
] as const) {
  if (!settingsColumns.has(column)) database.exec(`ALTER TABLE settings ADD COLUMN ${column} ${definition}`);
}

export { database };
