import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { database } from "@/lib/database";
import { createUuid } from "@/lib/uuid";
import {
  createWorkspaceDocument,
  deleteWorkspaceDocument,
  listWorkspaceDocuments,
  updateWorkspaceDocument,
} from "@/lib/workspace-document-store";

const responseHeaders = { "Cache-Control": "private, no-store" };
const documentFields = {
  title: z.string().trim().min(1).max(160),
  content: z.string().max(100_000),
  folder: z.string().trim().max(80),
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
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 420_000) {
      return { error: "Document data exceeds the request size limit." } as const;
    }
    return { value: JSON.parse(raw) as unknown } as const;
  } catch {
    return { error: "Invalid document request body." } as const;
  }
}

async function handleGet(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const search = new URL(request.url).searchParams.get("search") ?? "";
  if (search.length > 160) return NextResponse.json({ error: "Document search is too long." }, { status: 400, headers: responseHeaders });
  return NextResponse.json({
    documents: listWorkspaceDocuments(database, accountResult.account.id, search),
  }, { headers: responseHeaders });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object(documentFields).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a title and valid document content and folder." }, { status: 400, headers: responseHeaders });
  const now = new Date().toISOString();
  const document = createWorkspaceDocument(database, {
    ...parsed.data,
    id: createUuid(),
    userId: accountResult.account.id,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ document }, { status: 201, headers: responseHeaders });
}

async function handlePut(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object({ id: z.string().trim().min(1).max(160), ...documentFields }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a document ID, title, and valid content and folder." }, { status: 400, headers: responseHeaders });
  const { id, ...fields } = parsed.data;
  const document = updateWorkspaceDocument(database, accountResult.account.id, id, fields, new Date().toISOString());
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404, headers: responseHeaders });
  return NextResponse.json({ document }, { headers: responseHeaders });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers: responseHeaders });
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid document ID." }, { status: 400, headers: responseHeaders });
  if (!deleteWorkspaceDocument(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "Document not found." }, { status: 404, headers: responseHeaders });
  }
  return NextResponse.json({ deleted: true }, { headers: responseHeaders });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
