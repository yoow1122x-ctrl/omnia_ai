import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { clearMemories, deleteMemory, listMemories } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  return NextResponse.json({ memories: listMemories(session.user.id) }, { headers: { "Cache-Control": "no-store" } });
}

async function handleDelete(request: Request) {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const parsed = z.object({ memoryId: z.string().optional(), clearAll: z.boolean().optional() }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid memory request." }, { status: 400 });
  if (parsed.data.clearAll) return NextResponse.json({ deleted: clearMemories(session.user.id) });
  if (parsed.data.memoryId) {
    const deleted = deleteMemory(session.user.id, parsed.data.memoryId);
    if (!deleted) return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    return NextResponse.json({ deleted: true });
  }
  return NextResponse.json({ error: "Choose a memory or clear all." }, { status: 400 });
}

export const GET = withApiErrors(handleGet);
export const DELETE = withApiErrors(handleDelete);
