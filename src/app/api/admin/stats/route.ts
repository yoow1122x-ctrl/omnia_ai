import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminStats } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  return NextResponse.json(getAdminStats(database), { headers: { "Cache-Control": "no-store" } });
}

export const GET = withApiErrors(handleGet);
