import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { analyzeCsvBuffer } from "@/lib/data-analysis";
import { deleteDataAnalysis, listDataAnalyses, saveDataAnalysis } from "@/lib/data-analysis-store";
import { allowGuestRequest } from "@/lib/ai/guest-rate-limit";
import { database } from "@/lib/database";
import { getLibraryFile } from "@/lib/library-file-store";
import { createUuid } from "@/lib/uuid";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const MAX_ANALYSIS_FILE_SIZE = 5 * 1024 * 1024;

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

async function handleGet() {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  return NextResponse.json({ analyses: listDataAnalyses(database, accountResult.account.id) }, { headers });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  if (!allowGuestRequest(request, "data-analysis", 8)) {
    return NextResponse.json({ error: "Too many analysis requests. Wait a minute and try again." }, { status: 429, headers });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid data analysis request." }, { status: 400, headers });
  }
  const parsed = z.object({ fileId: z.string().trim().min(1).max(160) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Choose a CSV file from your File Library." }, { status: 400, headers });

  const file = getLibraryFile(database, accountResult.account.id, parsed.data.fileId);
  if (!file) return NextResponse.json({ error: "CSV file not found in your File Library." }, { status: 404, headers });
  if (file.mimeType !== "text/csv" || !file.name.toLowerCase().endsWith(".csv")) {
    return NextResponse.json({ error: "Data Analyst only accepts CSV files from your File Library." }, { status: 415, headers });
  }
  if (file.size > MAX_ANALYSIS_FILE_SIZE) {
    return NextResponse.json({ error: "CSV files must be 5 MB or smaller for analysis." }, { status: 413, headers });
  }

  let result;
  try {
    result = await analyzeCsvBuffer(file.content);
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "The CSV could not be analyzed.",
    }, { status: 422, headers });
  }
  const run = {
    id: createUuid(),
    fileId: file.id,
    fileName: file.name,
    createdAt: new Date().toISOString(),
    result,
  };
  saveDataAnalysis(database, { ...run, userId: accountResult.account.id });
  return NextResponse.json({ analysis: run }, { status: 201, headers });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid analysis deletion request." }, { status: 400, headers });
  }
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid analysis ID." }, { status: 400, headers });
  if (!deleteDataAnalysis(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "Analysis not found." }, { status: 404, headers });
  }
  return NextResponse.json({ deleted: true }, { headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const DELETE = withApiErrors(handleDelete);
