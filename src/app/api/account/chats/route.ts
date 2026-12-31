import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { deleteConversation, listConversations, saveConversations } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";

const chatSchema = z.object({
  id: z.string().min(1).max(160),
  title: z.string().min(1).max(200),
  mode: z.string().min(1).max(40),
  pinned: z.boolean().optional(),
  favorite: z.boolean().optional(),
  messages: z.array(z.object({ id: z.string(), role: z.enum(["user","assistant"]), content: z.string(), attachments: z.array(z.unknown()).optional(), createdAt: z.string() })).max(500),
  createdAt: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40),
});

async function handleGet() {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  return NextResponse.json({ chats: listConversations(session.user.id) }, { headers: { "Cache-Control": "no-store" } });
}

async function handlePut(request: Request) {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ chats: z.array(chatSchema).max(500) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid conversation data." }, { status: 400 });
  if (!saveConversations(session.user.id, parsed.data.chats)) return NextResponse.json({ error: "One or more conversations were not found." }, { status: 404 });
  return NextResponse.json({ chats: listConversations(session.user.id) });
}

async function handleDelete(request: Request) {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ conversationId: z.string().min(1).max(160) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
  const deleted = deleteConversation(session.user.id, parsed.data.conversationId);
  if (!deleted) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}

export const GET = withApiErrors(handleGet);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
