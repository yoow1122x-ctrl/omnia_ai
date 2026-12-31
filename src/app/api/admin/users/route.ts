import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { listAdminUsers } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const params = new URL(request.url).searchParams;
  const parsedPage = Number(params.get("page") ?? 1);
  const result = listAdminUsers(database, {
    query: (params.get("q") ?? "").slice(0, 100),
    status: params.get("status") ?? "all",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    activity: params.get("activity") ?? "all",
    page: Number.isInteger(parsedPage) ? parsedPage : 1,
  });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withApiErrors(handleGet);
