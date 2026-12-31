import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { isAdminEmail } from "@/lib/admin-policy";
import { withApiErrors } from "@/lib/api-errors";

async function handleGet() {
  const session = await auth();
  if (session?.user?.suspended) return NextResponse.json({ authenticated: false, suspended: true }, { status: 200 });
  if (session?.user?.deleted) return NextResponse.json({ authenticated: false, deleted: true }, { status: 200 });
  if (!session?.user?.id) return NextResponse.json({ authenticated: false }, { status: 200 });
  const account = {
    id: session.user.id,
    name: session.user.name ?? "Google user",
    email: session.user.email ?? "",
    image: session.user.image ?? "",
  };
  ensureUser(account.id, account.name, account.email, account.image);
  return NextResponse.json({ authenticated: true, account, isAdmin: isAdminEmail(account.email) }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withApiErrors(handleGet);
