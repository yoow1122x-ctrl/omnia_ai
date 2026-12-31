import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { createAutomationWorkflow, deleteAutomationWorkflow, listAutomationWorkflows, updateAutomationWorkflow } from "@/lib/automation-store";
import { database } from "@/lib/database";
import { createUuid } from "@/lib/uuid";

const headers = { "Cache-Control": "private, no-store" };
const workflowFields = {
  title: z.string().trim().min(1).max(120),
  instructions: z.string().trim().min(5).max(4000),
  outputTitle: z.string().trim().min(1).max(160),
  outputFolder: z.string().trim().max(80),
};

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

async function readJson(request: Request) {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 500_000) {
      return { error: "Workflow configuration exceeds the request size limit." } as const;
    }
    return { value: JSON.parse(raw) as unknown } as const;
  } catch {
    return { error: "Invalid workflow request body." } as const;
  }
}

async function handleGet(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const search = new URL(request.url).searchParams.get("search") ?? "";
  if (search.length > 120) return NextResponse.json({ error: "Workflow search is too long." }, { status: 400, headers });
  return NextResponse.json({ workflows: listAutomationWorkflows(database, accountResult.account.id, search) }, { headers });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object(workflowFields).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a workflow name, instructions, and output document title." }, { status: 400, headers });
  const now = new Date().toISOString();
  const workflow = createAutomationWorkflow(database, {
    ...parsed.data,
    id: createUuid(),
    userId: accountResult.account.id,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ workflow }, { status: 201, headers });
}

async function handlePut(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object({ id: z.string().trim().min(1).max(160), ...workflowFields }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a workflow ID and valid configuration." }, { status: 400, headers });
  const { id, ...fields } = parsed.data;
  const workflow = updateAutomationWorkflow(database, accountResult.account.id, id, fields, new Date().toISOString());
  if (!workflow) return NextResponse.json({ error: "Workflow not found." }, { status: 404, headers });
  return NextResponse.json({ workflow }, { headers });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid workflow ID." }, { status: 400, headers });
  if (!deleteAutomationWorkflow(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "Workflow not found." }, { status: 404, headers });
  }
  return NextResponse.json({ deleted: true }, { headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
