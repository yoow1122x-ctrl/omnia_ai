import { database } from "@/lib/database";
import { addAccountTombstone, isAccountTombstoned } from "@/lib/account-tombstones";
import { createUuid } from "@/lib/uuid";
import { listWebsiteProjects } from "@/lib/websites-data";
import { listWorkspaceProjects } from "@/lib/workspace-project-store";
import { listResearchRuns } from "@/lib/research-store";
import { listWorkspaceDocuments } from "@/lib/workspace-document-store";
import { listDataAnalyses } from "@/lib/data-analysis-store";
import { listPresentations } from "@/lib/presentation-store";
import { listAutomationRuns, listAutomationWorkflows } from "@/lib/automation-store";
import type { VoicePreferences } from "@/lib/voice-preferences";
import { canSaveConversation as canSaveConversationRecord, saveConversationRecord, saveConversationRecords } from "@/lib/conversation-store";
import type { AccountConversation } from "@/lib/conversation-store";

export type { AccountConversation, AccountMessage } from "@/lib/conversation-store";

export function ensureUser(id: string, name: string, email: string, image: string) {
  if (isAccountTombstoned(database, id)) throw new Error("Account data was deleted. Sign in again to create a new account.");
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO users(id,name,email,image,created_at,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,image=excluded.image,updated_at=excluded.updated_at
  `).run(id, name, email, image, now, now);
  database.prepare("INSERT OR IGNORE INTO settings(user_id) VALUES (?)").run(id);
}

export function getAccountStatus(userId: string): "active" | "suspended" | "deleted" {
  const row = database.prepare("SELECT status FROM users WHERE id=?").get(userId) as { status?: string } | undefined;
  if (!row && isAccountTombstoned(database, userId)) return "deleted";
  return row?.status === "suspended" ? "suspended" : "active";
}

export function listConversations(userId: string): AccountConversation[] {
  const conversationRows = database.prepare("SELECT * FROM conversations WHERE user_id=? ORDER BY updated_at DESC").all(userId) as Array<{ id: string; title: string; mode: string; pinned: number; favorite: number; created_at: string; updated_at: string }>;
  const messageStatement = database.prepare("SELECT * FROM messages WHERE conversation_id=? AND user_id=? ORDER BY created_at ASC");
  return conversationRows.map((row) => ({
    id: row.id,
    title: row.title,
    mode: row.mode,
    pinned: Boolean(row.pinned),
    favorite: Boolean(row.favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messages: (messageStatement.all(row.id, userId) as Array<{ id: string; role: "user" | "assistant"; content: string; attachments: string; created_at: string }>).map((message) => {
      let attachments: unknown[] = [];
      try { attachments = JSON.parse(message.attachments) as unknown[]; } catch { attachments = []; }
      return { id: message.id, role: message.role, content: message.content, attachments, createdAt: message.created_at };
    }),
  }));
}

export function canSaveConversation(userId: string, conversationId: string) {
  return canSaveConversationRecord(database, userId, conversationId);
}

export function saveConversation(userId: string, conversation: AccountConversation, db: typeof database = database) {
  return saveConversationRecord(db, userId, conversation);
}

export function saveConversations(userId: string, conversations: AccountConversation[], db: typeof database = database) {
  return saveConversationRecords(db, userId, conversations);
}

export function deleteConversation(userId: string, conversationId: string) {
  return database.prepare("DELETE FROM conversations WHERE id=? AND user_id=?").run(conversationId, userId).changes;
}

export function listMemories(userId: string) {
  return (database.prepare("SELECT id,content,created_at,updated_at,source_conversation_id FROM memories WHERE user_id=? ORDER BY updated_at DESC").all(userId) as Array<{ id: string; content: string; created_at: string; updated_at: string; source_conversation_id: string | null }>).map((row) => ({ id: row.id, content: row.content, createdAt: row.created_at, updatedAt: row.updated_at, sourceConversationId: row.source_conversation_id }));
}

export function addMemory(userId: string, content: string, sourceConversationId?: string) {
  const normalized = content.trim();
  if (!normalized || normalized.length > 500) return;
  const existing = (database.prepare("SELECT id,content FROM memories WHERE user_id=?").all(userId) as Array<{ id: string; content: string }>).find((memory) => memory.content.toLocaleLowerCase() === normalized.toLocaleLowerCase());
  if (existing) return;
  const now = new Date().toISOString();
  database.prepare("INSERT INTO memories(id,user_id,content,source_conversation_id,created_at,updated_at) VALUES(?,?,?,?,?,?)").run(createUuid(), userId, normalized, sourceConversationId ?? null, now, now);
}

export function deleteMemory(userId: string, memoryId: string) {
  return database.prepare("DELETE FROM memories WHERE id=? AND user_id=?").run(memoryId, userId).changes;
}

export function clearMemories(userId: string) {
  return database.prepare("DELETE FROM memories WHERE user_id=?").run(userId).changes;
}

export function getSettings(userId: string) {
  return database.prepare("SELECT * FROM settings WHERE user_id=?").get(userId) as {
    memory_enabled: number;
    language: string;
    compact_responses: number;
    theme: string;
    notifications: number;
    voice_profile: string;
    voice_name: string;
    voice_rate: number;
    voice_volume: number;
    voice_muted: number;
    voice_auto_play: number;
    voice_auto_listen: number;
    voice_sound_effects: number;
    voice_microphone_device_id: string;
    voice_speech_language: string;
  } | undefined;
}

export function saveSettings(userId: string, settings: { memoryEnabled?: boolean; language?: string; compactResponses?: boolean; theme?: "dark" | "light"; notifications?: boolean; voice?: Partial<VoicePreferences> }) {
  const current = getSettings(userId) ?? { memory_enabled: 1, language: "en", compact_responses: 0, theme: "dark", notifications: 0, voice_profile: "nova", voice_name: "", voice_rate: 1, voice_volume: 1, voice_muted: 0, voice_auto_play: 0, voice_auto_listen: 1, voice_sound_effects: 0, voice_microphone_device_id: "", voice_speech_language: "auto" };
  database.prepare("UPDATE settings SET memory_enabled=?,language=?,compact_responses=?,theme=?,notifications=?,voice_profile=?,voice_name=?,voice_rate=?,voice_volume=?,voice_muted=?,voice_auto_play=?,voice_auto_listen=?,voice_sound_effects=?,voice_microphone_device_id=?,voice_speech_language=? WHERE user_id=?").run(
    settings.memoryEnabled === undefined ? current.memory_enabled : settings.memoryEnabled ? 1 : 0,
    settings.language ?? current.language,
    settings.compactResponses === undefined ? current.compact_responses : settings.compactResponses ? 1 : 0,
    settings.theme ?? current.theme,
    settings.notifications === undefined ? current.notifications : settings.notifications ? 1 : 0,
    settings.voice?.voiceProfile ?? current.voice_profile,
    settings.voice?.voiceName ?? current.voice_name,
    settings.voice?.rate ?? current.voice_rate,
    settings.voice?.volume ?? current.voice_volume,
    settings.voice?.muted === undefined ? current.voice_muted : settings.voice.muted ? 1 : 0,
    settings.voice?.autoPlay === undefined ? current.voice_auto_play : settings.voice.autoPlay ? 1 : 0,
    settings.voice?.autoListen === undefined ? current.voice_auto_listen : settings.voice.autoListen ? 1 : 0,
    settings.voice?.soundEffects === undefined ? current.voice_sound_effects : settings.voice.soundEffects ? 1 : 0,
    settings.voice?.microphoneDeviceId ?? current.voice_microphone_device_id,
    settings.voice?.speechLanguage ?? current.voice_speech_language,
    userId,
  );
}

export function deleteAccountData(userId: string) {
  return database.transaction(() => {
    const user = database.prepare("SELECT id FROM users WHERE id=?").get(userId);
    if (!user) return 0;
    addAccountTombstone(database, userId);
    return database.prepare("DELETE FROM users WHERE id=?").run(userId).changes;
  })();
}

export function exportAccountData(userId: string) {
  const user = database.prepare("SELECT id,name,email,created_at FROM users WHERE id=?").get(userId) as {
    id: string; name: string; email: string; created_at: string;
  } | undefined;
  if (!user) return null;
  return {
    exportedAt: new Date().toISOString(),
    profile: { id: user.id, name: user.name, email: user.email, registeredAt: user.created_at },
    settings: getSettings(userId),
    conversations: listConversations(userId),
    memories: listMemories(userId),
    websites: listWebsiteProjects(userId),
    projects: listWorkspaceProjects(database, userId),
    researchRuns: listResearchRuns(database, userId),
    documents: listWorkspaceDocuments(database, userId),
    dataAnalyses: listDataAnalyses(database, userId),
    presentations: listPresentations(database, userId),
    automationWorkflows: listAutomationWorkflows(database, userId),
    automationRuns: listAutomationRuns(database, userId),
  };
}

