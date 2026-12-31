import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ensureUser, getAccountStatus } from "@/lib/account-data";
import { getAdminEmails, isAdminEmail } from "@/lib/admin-policy";

export { isAdminEmail };

export type AdminIdentity = {
  id: string;
  email: string;
  name: string;
  image: string;
};

export async function requireAdmin(): Promise<
  { admin: AdminIdentity; response?: never } | { admin?: never; response: NextResponse }
> {
  if (!getAdminEmails().size) {
    return { response: NextResponse.json({ error: "Admin access is not configured." }, { status: 503 }) };
  }
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) {
    return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  }
  if (!isAdminEmail(user.email)) {
    return { response: NextResponse.json({ error: "Administrator access required." }, { status: 403 }) };
  }
  const accountStatus = getAccountStatus(user.id);
  if (accountStatus !== "active") {
    return { response: NextResponse.json({ error: "This account is suspended or unavailable." }, { status: 403 }) };
  }

  const admin = {
    id: user.id,
    email: user.email,
    name: user.name ?? "OMNIA administrator",
    image: user.image ?? "",
  };
  ensureUser(admin.id, admin.name, admin.email, admin.image);
  return { admin };
}
