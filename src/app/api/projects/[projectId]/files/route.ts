import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { database } from "@/lib/database";
import { getLibraryFileMetadata } from "@/lib/library-file-store";
import { getWorkspaceProject, linkWorkspaceProjectFile, listWorkspaceProjectFiles, unlinkWorkspaceProjectFile, type WorkspaceProject } from "@/lib/workspace-project-store";

type RouteContext = { params: Promise<{ projectId: string }> };
const headers = { "Cache-Control": "private, no-store" };
const idSchema = z.string().trim().min(1).max(160);
type ProjectResolution = { ok: true; project: WorkspaceProject } | { ok: false; response: NextResponse };

async function getAccount() {
  const session = await auth();
  if (session?.user?.deleted) return { response: NextResponse.json({ error: "This account's data has been deleted." }, { status: 410, headers }) };
  if (session?.user?.suspended) return { response: NextResponse.json({ error: "This account is suspended." }, { status: 403, headers }) };
  if (!session?.user?.id) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401, headers }) };
  const account = {
    id: session.user.id,
    name: session.user.name ?? "Google user",
    email: session.user.email ?? "",
    image: session.user.image ?? "",
  };
  ensureUser(account.id, account.name, account.email, account.image);
  return { account };
}

async function resolveProject(context: RouteContext, userId: string): Promise<ProjectResolution> {
  const projectId = idSchema.safeParse((await context.params).projectId);
  if (!projectId.success) return { ok: false, response: NextResponse.json({ error: "Invalid project ID." }, { status: 400, headers }) };
  const project = getWorkspaceProject(database, userId, projectId.data);
  if (!project) return { ok: false, response: NextResponse.json({ error: "Project not found." }, { status: 404, headers }) };
  return { ok: true, project };
}

async function handleGet(_request: Request, context: RouteContext) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const result = await resolveProject(context, accountResult.account.id);
  if (!result.ok) return result.response;
  const files = listWorkspaceProjectFiles(database, accountResult.account.id, result.project.id);
  return NextResponse.json({ files }, { headers });
}

async function handlePost(request: Request, context: RouteContext) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const result = await resolveProject(context, accountResult.account.id);
  if (!result.ok) return result.response;
  if (Number(request.headers.get("content-length") ?? 0) > 4_000) {
    return NextResponse.json({ error: "Project file link request is too large." }, { status: 413, headers });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid project file link request." }, { status: 400, headers });
  }
  const parsed = z.object({ fileId: idSchema }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid file ID." }, { status: 400, headers });
  if (!getLibraryFileMetadata(database, accountResult.account.id, parsed.data.fileId)) {
    return NextResponse.json({ error: "File not found." }, { status: 404, headers });
  }
  const linked = linkWorkspaceProjectFile(database, accountResult.account.id, result.project.id, parsed.data.fileId, new Date().toISOString());
  if (!linked) return NextResponse.json({ error: "This file is already attached to the project." }, { status: 409, headers });
  return NextResponse.json({ files: listWorkspaceProjectFiles(database, accountResult.account.id, result.project.id) }, { status: 201, headers });
}

async function handleDelete(request: Request, context: RouteContext) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const result = await resolveProject(context, accountResult.account.id);
  if (!result.ok) return result.response;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid project file removal request." }, { status: 400, headers });
  }
  const parsed = z.object({ fileId: idSchema }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid file ID." }, { status: 400, headers });
  const removed = unlinkWorkspaceProjectFile(database, accountResult.account.id, result.project.id, parsed.data.fileId);
  if (!removed) return NextResponse.json({ error: "Project file not found." }, { status: 404, headers });
  return NextResponse.json({ files: listWorkspaceProjectFiles(database, accountResult.account.id, result.project.id) }, { headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const DELETE = withApiErrors(handleDelete);
