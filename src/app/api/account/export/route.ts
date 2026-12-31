import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { exportAccountData } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410 });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const data = exportAccountData(session.user.id);
  if (!data) return NextResponse.json({ error: "Account data was not found." }, { status: 404 });
  return new NextResponse(JSON.stringify(data), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="omnia-account-export.json"',
    },
  });
}

export const GET = withApiErrors(handleGet);
