import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type StoredAccount = {
  id: string;
  name: string;
  email: string;
  image: string;
  updatedAt: string;
};

export type StoredChat = {
  id: string;
  title: string;
  mode: string;
  messages: unknown[];
  createdAt: string;
  updatedAt: string;
};

const dataDirectory = path.join(process.cwd(), ".data", "omnia");
const accountsFile = path.join(dataDirectory, "accounts.json");
const chatsFile = path.join(dataDirectory, "chats.json");

async function ensureDirectory() {
  await mkdir(dataDirectory, { recursive: true });
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  await ensureDirectory();
  try { return JSON.parse(await readFile(file, "utf8")) as T; } catch { return fallback; }
}

async function writeJson(file: string, value: unknown) {
  await ensureDirectory();
  await writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

export async function upsertAccount(account: StoredAccount) {
  const accounts = await readJson<StoredAccount[]>(accountsFile, []);
  const existingIndex = accounts.findIndex((item) => item.id === account.id);
  if (existingIndex >= 0) accounts[existingIndex] = account; else accounts.push(account);
  await writeJson(accountsFile, accounts);
  return account;
}

export async function getAccountChats(userId: string) {
  const chats = await readJson<Record<string, StoredChat[]>>(chatsFile, {});
  return chats[userId] ?? [];
}

export async function replaceAccountChats(userId: string, conversations: StoredChat[]) {
  const chats = await readJson<Record<string, StoredChat[]>>(chatsFile, {});
  chats[userId] = conversations;
  await writeJson(chatsFile, chats);
}

export async function mergeGuestChats(userId: string, guestChats: StoredChat[]) {
  const current = await getAccountChats(userId);
  const byId = new Map(current.map((chat) => [chat.id, chat]));
  for (const chat of guestChats) if (!byId.has(chat.id)) byId.set(chat.id, chat);
  const merged = Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  await replaceAccountChats(userId, merged);
  return merged;
}
