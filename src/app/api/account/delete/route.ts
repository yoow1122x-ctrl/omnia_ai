import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteAccountData } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";

function deletedResponse() {
  const response = NextResponse.json({ deleted: true });
  response.cookies.delete("authjs.session-token");
  response.cookies.delete("__Secure-authjs.session-token");
  return response;
}

async function handleDelete() {
  const session = await auth();
  if (session?.user?.deleted) return deletedResponse();
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!deleteAccountData(session.user.id)) return NextResponse.json({ error: "Account data was not found." }, { status: 404 });
  return deletedResponse();
}

export const DELETE = withApiErrors(handleDelete);
