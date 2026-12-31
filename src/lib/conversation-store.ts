import type Database from "better-sqlite3";

export type AccountMessage = { id: string; role: "user" | "assistant"; content: string; attachments?: unknown[]; createdAt: string };
export type AccountConversation = { id: string; title: string; mode: string; messages: AccountMessage[]; createdAt: string; updatedAt: string; pinned?: boolean; favorite?: boolean };

function persistConversation(db: Database.Database, userId: string, conversation: AccountConversation) {
  const existing = db.prepare("SELECT user_id,pinned,favorite FROM conversations WHERE id=?").get(conversation.id) as { user_id: string; pinned: number; favorite: number } | undefined;
  if (existing && existing.user_id !== userId) return false;
  const pinned = conversation.pinned === undefined ? Boolean(existing?.pinned) : conversation.pinned;
  const favorite = conversation.favorite === undefined ? Boolean(existing?.favorite) : conversation.favorite;
  db.prepare(`
    INSERT INTO conversations(id,user_id,title,mode,pinned,favorite,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,mode=excluded.mode,pinned=excluded.pinned,favorite=excluded.favorite,updated_at=excluded.updated_at
  `).run(conversation.id, userId, conversation.title, conversation.mode, pinned ? 1 : 0, favorite ? 1 : 0, conversation.createdAt, conversation.updatedAt);
  db.prepare("DELETE FROM messages WHERE conversation_id=? AND user_id=?").run(conversation.id, userId);
  const insert = db.prepare("INSERT INTO messages(id,conversation_id,user_id,role,content,attachments,created_at) VALUES(?,?,?,?,?,?,?)");
  for (const message of conversation.messages) {
    insert.run(message.id, conversation.id, userId, message.role, message.content, JSON.stringify(message.attachments ?? []), message.createdAt);
  }
  return true;
}

export function canSaveConversation(db: Database.Database, userId: string, conversationId: string) {
  const existing = db.prepare("SELECT user_id FROM conversations WHERE id=?").get(conversationId) as { user_id: string } | undefined;
  return !existing || existing.user_id === userId;
}

export function saveConversationRecord(db: Database.Database, userId: string, conversation: AccountConversation) {
  return db.transaction(() => persistConversation(db, userId, conversation))();
}

export function saveConversationRecords(db: Database.Database, userId: string, conversations: AccountConversation[]) {
  const ownershipConflict = new Error("Conversation ownership conflict.");
  try {
    return db.transaction(() => {
      for (const conversation of conversations) {
        if (!persistConversation(db, userId, conversation)) throw ownershipConflict;
      }
      return true;
    })();
  } catch (error) {
    if (error === ownershipConflict) return false;
    throw error;
  }
}
