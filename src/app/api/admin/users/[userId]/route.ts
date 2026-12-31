import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { isAdminEmail } from "@/lib/admin-policy";
import { deleteAdminUser, getAdminUserDetails, getAdminUserIdentity, recordAdminEvent, setAdminUserStatus } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";

type RouteContext = { params: Promise<{ userId: string }> };
const idSchema = z.string().trim().min(1).max(160);

async function handleGet(_request: Request, context: RouteContext) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const userId = idSchema.safeParse((await context.params).userId);
  if (!userId.success) return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  recordAdminEvent(database, {
    actorId: authorization.admin.id,
    actorEmail: authorization.admin.email,
    targetId: userId.data,
    action: "viewed_user_content",
  });
  const result = getAdminUserDetails(database, userId.data);
  return result
    ? NextResponse.json(result, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ error: "User not found." }, { status: 404 });
}

async function handlePatch(request: Request, context: RouteContext) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const userId = idSchema.safeParse((await context.params).userId);
  if (!userId.success) return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid status request." }, { status: 400 });
  }
  const parsed = z.object({ status: z.enum(["active", "suspended"]) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Choose active or suspended status." }, { status: 400 });
  const target = getAdminUserIdentity(database, userId.data);
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (target.id === authorization.admin.id || isAdminEmail(target.email)) {
    return NextResponse.json({ error: "Administrator accounts cannot be suspended or changed here." }, { status: 403 });
  }
  const result = setAdminUserStatus(database, {
    actorId: authorization.admin.id,
    actorEmail: authorization.admin.email,
    targetId: target.id,
    status: parsed.data.status,
  });
  return result === "updated"
    ? NextResponse.json({ updated: true, status: parsed.data.status })
    : NextResponse.json({ error: "User not found." }, { status: 404 });
}

async function handleDelete(_request: Request, context: RouteContext) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const userId = idSchema.safeParse((await context.params).userId);
  if (!userId.success) return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  const target = getAdminUserIdentity(database, userId.data);
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (target.id === authorization.admin.id || isAdminEmail(target.email)) {
    return NextResponse.json({ error: "Administrator data cannot be deleted here." }, { status: 403 });
  }
  const deleted = deleteAdminUser(database, {
    actorId: authorization.admin.id,
    actorEmail: authorization.admin.email,
    targetId: target.id,
  });
  return deleted
    ? NextResponse.json({ deleted: true })
    : NextResponse.json({ error: "User not found." }, { status: 404 });
}

export const GET = withApiErrors(handleGet);
export const PATCH = withApiErrors(handlePatch);
export const DELETE = withApiErrors(handleDelete);
