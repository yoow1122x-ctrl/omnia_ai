import type { AiMode } from "@/lib/ai/modes";

export const GUEST_SESSION_KEY = "omnia-guest-session";
export const GUEST_CHATS_KEY = "omnia-guest-chats";
export const GUEST_PREFERENCES_KEY = "omnia-guest-preferences";

export type GuestAttachment = {
  name: string;
  mimeType: string;
  size: number;
  base64?: string;
  kind?: "generated-image";
  prompt?: string;
  aspectRatio?: string;
  imageSize?: string;
};
export type GuestMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  attachments?: GuestAttachment[];
};
export type GuestChat = { id: string; title: string; mode: AiMode; messages: GuestMessage[]; createdAt: string; updatedAt: string; pinned?: boolean; favorite?: boolean };

export function startGuestSession() {
  // Guest sessions intentionally have no browser-persistent state.
}

export function readGuestChats(): GuestChat[] {
  return [];
}

export function writeGuestChats() {
  return true;
}

export function clearGuestSession() {
  localStorage.removeItem(GUEST_SESSION_KEY);
  localStorage.removeItem(GUEST_CHATS_KEY);
  localStorage.removeItem(GUEST_PREFERENCES_KEY);
}