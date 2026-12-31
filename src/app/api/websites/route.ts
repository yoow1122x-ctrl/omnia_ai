import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { withApiErrors } from "@/lib/api-errors";
import { ensureUser } from "@/lib/account-data";
import { deleteWebsiteProject, getWebsiteProject, listWebsiteProjects, saveWebsiteProject } from "@/lib/websites-data";
import { normalizeProjectFiles, safeProjectName, type WebsiteProject } from "@/lib/web-builder/project";

const headers = { "Cache-Control": "no-store" };
const projectSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(4000),
  summary: z.string().trim().min(1).max(2000),
  files: z.array(z.object({ path: z.string(), content: z.string() })).max(30),
});

type WebsiteSession = {
  user?: { id?: string; name?: string | null; email?: string | null; image?: string | null; suspended?: boolean; deleted?: boolean };
} | null;

function accountDetails(session: WebsiteSession) {
  const userId = session?.user?.id;
  if (!userId || session?.user?.suspended || session?.user?.deleted) return null;
  return {
    id: userId,
    name: session.user?.name ?? "Google user",
    email: session.user?.email ?? "",
    image: session.user?.image ?? "",
  };
}

function accountRestriction(session: WebsiteSession) {
  if (session?.user?.deleted) return NextResponse.json({ error: "This account's data has been deleted." }, { status: 410, headers });
  if (session?.user?.suspended) return NextResponse.json({ error: "This account is suspended." }, { status: 403, headers });
  return null;
}

async function handleGet(request: Request) {
  const session = await auth();
  const restricted = accountRestriction(session);
  if (restricted) return restricted;
  const account = accountDetails(session);
  if (!account) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers });
  ensureUser(account.id, account.name, account.email, account.image);
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const project = getWebsiteProject(account.id, id);
    return project ? NextResponse.json({ project }, { headers }) : NextResponse.json({ error: "Website not found." }, { status: 404, headers });
  }
  return NextResponse.json({ projects: listWebsiteProjects(account.id) }, { headers });
}

async function readProject(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 1_000_000) return { error: "Project source is too large.", status: 413 } as const;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { error: "Invalid project request body.", status: 400 } as const;
  }
  const parsed = projectSchema.safeParse(raw);
  if (!parsed.success) return { error: "Provide a valid project name and source files.", status: 400 } as const;
  try {
    const project: WebsiteProject = {
      ...parsed.data,
      name: safeProjectName(parsed.data.name),
      files: normalizeProjectFiles(parsed.data.files, parsed.data.name),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { project } as const;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Project source validation failed.", status: 400 } as const;
  }
}

async function handlePost(request: Request) {
  const session = await auth();
  const restricted = accountRestriction(session);
  if (restricted) return restricted;
  const account = accountDetails(session);
  if (!account) return NextResponse.json({ error: "Sign in with Google to save websites." }, { status: 401, headers });
  const result = await readProject(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status, headers });
  ensureUser(account.id, account.name, account.email, account.image);
  const project = result.project;
  if (!saveWebsiteProject(account.id, project)) return NextResponse.json({ error: "This project ID is already in use." }, { status: 409, headers });
  return NextResponse.json({ project }, { status: 201, headers });
}

async function handlePut(request: Request) {
  const session = await auth();
  const restricted = accountRestriction(session);
  if (restricted) return restricted;
  const account = accountDetails(session);
  if (!account) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers });
  const result = await readProject(request);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status, headers });
  ensureUser(account.id, account.name, account.email, account.image);
  const previous = getWebsiteProject(account.id, result.project.id);
  if (!previous) return NextResponse.json({ error: "Website not found." }, { status: 404, headers });
  const project = { ...result.project, createdAt: previous.createdAt };
  if (!saveWebsiteProject(account.id, project)) return NextResponse.json({ error: "This project does not belong to your account." }, { status: 404, headers });
  return NextResponse.json({ project }, { headers });
}

async function handleDelete(request: Request) {
  const session = await auth();
  const restricted = accountRestriction(session);
  if (restricted) return restricted;
  const account = accountDetails(session);
  if (!account) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers });
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid delete request." }, { status: 400, headers });
  }
  const parsed = z.object({ id: z.string().trim().min(1).max(128) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide a website ID." }, { status: 400, headers });
  const deleted = deleteWebsiteProject(account.id, parsed.data.id);
  return deleted ? NextResponse.json({ deleted: true }, { headers }) : NextResponse.json({ error: "Website not found." }, { status: 404, headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
