import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { database } from "@/lib/database";
import { getWorkspaceProject } from "@/lib/workspace-project-store";

type RouteContext = { params: Promise<{ projectId: string }> };
const headers = { "Cache-Control": "private, no-store" };
const idSchema = z.string().trim().min(1).max(160);

async function handleGet(_request: Request, context: RouteContext) {
  const session = await auth();
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410, headers });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403, headers });
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers });
  const projectId = idSchema.safeParse((await context.params).projectId);
  if (!projectId.success) return NextResponse.json({ error: "Invalid project ID." }, { status: 400, headers });
  const account = {
    id: session.user.id,
    name: session.user.name ?? "Google user",
    email: session.user.email ?? "",
    image: session.user.image ?? "",
  };
  ensureUser(account.id, account.name, account.email, account.image);
  const project = getWorkspaceProject(database, account.id, projectId.data);
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404, headers });
  return NextResponse.json({ project }, { headers });
}

export const GET = withApiErrors(handleGet);
