import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminUserDetails, recordAdminEvent } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";

type RouteContext = { params: Promise<{ userId: string }> };

async function handleGet(_request: Request, context: RouteContext) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const userId = (await context.params).userId;
  if (!userId || userId.length > 160) return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  recordAdminEvent(database, {
    actorId: authorization.admin.id,
    actorEmail: authorization.admin.email,
    targetId: userId,
    action: "exported_user_data",
  });
  const data = getAdminUserDetails(database, userId);
  if (!data) return NextResponse.json({ error: "User not found." }, { status: 404 });
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="omnia-user-${encodeURIComponent(userId)}-export.json"`,
    },
  });
}

export const GET = withApiErrors(handleGet);
