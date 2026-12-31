import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { database } from "@/lib/database";
import { createUuid } from "@/lib/uuid";
import { createPresentation, deletePresentation, listPresentations, updatePresentation } from "@/lib/presentation-store";

const headers = { "Cache-Control": "private, no-store" };
const slideSchema = z.object({
  id: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(120),
  content: z.string().max(8000),
});
const deckFields = {
  title: z.string().trim().min(1).max(160),
  theme: z.enum(["violet", "midnight", "light"]),
  slides: z.array(slideSchema).min(1).max(100),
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
    if (new TextEncoder().encode(raw).byteLength > 1_200_000) {
      return { error: "Presentation data exceeds the request size limit." } as const;
    }
    return { value: JSON.parse(raw) as unknown } as const;
  } catch {
    return { error: "Invalid presentation request body." } as const;
  }
}

async function handleGet(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const search = new URL(request.url).searchParams.get("search") ?? "";
  if (search.length > 120) return NextResponse.json({ error: "Presentation search is too long." }, { status: 400, headers });
  return NextResponse.json({ presentations: listPresentations(database, accountResult.account.id, search) }, { headers });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object(deckFields).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a title, theme, and between 1 and 100 valid slides." }, { status: 400, headers });
  const now = new Date().toISOString();
  const presentation = createPresentation(database, {
    ...parsed.data,
    id: createUuid(),
    userId: accountResult.account.id,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ presentation }, { status: 201, headers });
}

async function handlePut(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object({ id: z.string().trim().min(1).max(160), ...deckFields }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a presentation ID and valid title, theme, and slides." }, { status: 400, headers });
  const { id, ...fields } = parsed.data;
  const presentation = updatePresentation(database, accountResult.account.id, id, fields, new Date().toISOString());
  if (!presentation) return NextResponse.json({ error: "Presentation not found." }, { status: 404, headers });
  return NextResponse.json({ presentation }, { headers });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const body = await readJson(request);
  if ("error" in body) return NextResponse.json({ error: body.error }, { status: 400, headers });
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid presentation ID." }, { status: 400, headers });
  if (!deletePresentation(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "Presentation not found." }, { status: 404, headers });
  }
  return NextResponse.json({ deleted: true }, { headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const PUT = withApiErrors(handlePut);
export const DELETE = withApiErrors(handleDelete);
