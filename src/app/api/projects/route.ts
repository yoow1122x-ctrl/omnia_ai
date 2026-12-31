import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { database } from "@/lib/database";
import { createUuid } from "@/lib/uuid";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  listWorkspaceProjects,
  updateWorkspaceProject,
} from "@/lib/workspace-project-store";

const responseHeaders = { "Cache-Control": "no-store" };
const projectFields = {
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(2000),
  instructions: z.string().trim().max(4000),
};

async function getAccount() {
  const session = await auth();
  if (session?.user?.deleted) return { response: NextResponse.json({ error: "This account's data has been deleted." }, { status: 410, headers: responseHeaders }) };
  if (session?.user?.suspended) return { response: NextResponse.json({ error: "This account is suspended." }, { status: 403, headers: responseHeaders }) };
  if (!session?.user?.id) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401, headers: responseHeaders }) };
  const account = {
    id: session.user.id,
    name: session.user.name ?? "Google user",
    email: session.user.email ?? "",
    image: session.user.image ?? "",
  };
  ensureUser(account.id, account.name, account.email, account.image);
  return { account };
}

async function readJson(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 16_000) {
    return { error: "Project data exceeds the request size limit." } as const;
  }
  try {
    return { value: await request.json() } as const;
  } catch {
    return { error: "Invalid project request body." } as const;
  }
}

async function handleGet(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const search = new URL(request.url).searchParams.get("search") ?? "";
  if (search.length > 120) return NextResponse.json({ error: "Project search is too long." }, { status: 400, headers: responseHeaders });
  const projects = listWorkspaceProjects(database, accountResult.account.id, search);
  return NextResponse.json({ projects }, { headers: responseHeaders });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object(projectFields).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a name and valid project details." }, { status: 400, headers: responseHeaders });
  const now = new Date().toISOString();
  const project = createWorkspaceProject(database, {
    ...parsed.data,
    id: createUuid(),
    userId: accountResult.account.id,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ project }, { status: 201, headers: responseHeaders });
}

async function handlePut(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object({ id: z.string().trim().min(1).max(160), ...projectFields }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a project ID, name, and valid project details." }, { status: 400, headers: responseHeaders });
  const { id, ...fields } = parsed.data;
  const project = updateWorkspaceProject(database, accountResult.account.id, id, fields, new Date().toISOString());
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404, headers: responseHeaders });
  return NextResponse.json({ project }, { headers: responseHeaders });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid project ID." }, { status: 400, headers: responseHeaders });
  if (!deleteWorkspaceProject(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "Project not found." }, { status: 404, headers: responseHeaders });
  }
  return NextResponse.json({ deleted: true }, { headers: responseHeaders });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
