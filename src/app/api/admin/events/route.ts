import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listAdminEvents, listSystemErrors } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const configured = Number(process.env.OMNIA_ADMIN_LOG_RETENTION_DAYS ?? 180);
  const retentionDays = Number.isFinite(configured) ? Math.max(1, Math.min(3650, Math.floor(configured))) : 180;
  return NextResponse.json({
    events: listAdminEvents(database),
    errors: listSystemErrors(database),
    retentionDays,
  }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withApiErrors(handleGet);
