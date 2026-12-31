import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { ensureUser } from "@/lib/account-data";
import { withApiErrors } from "@/lib/api-errors";
import { allowGuestRequest } from "@/lib/ai/guest-rate-limit";
import { database } from "@/lib/database";
import { createUuid } from "@/lib/uuid";
import { deleteLibraryFile, getLibraryFile, listLibraryFiles, saveLibraryFiles } from "@/lib/library-file-store";
import type { LibraryFileMetadata } from "@/lib/library-file-store";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_TOTAL_SIZE = 50 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 5;
const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const previewableMimeTypes = new Set(["application/pdf", "text/plain", "text/csv", "image/png", "image/jpeg", "image/webp"]);
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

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

function sanitizedFileName(name: string) {
  return name
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .replace(/^[. ]+/, "_")
    .trim()
    .slice(0, 160);
}

function matchesFileSignature(mimeType: string, buffer: Buffer) {
  if (mimeType === "application/pdf") return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mimeType === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/jpeg") return buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  if (mimeType === "image/webp") return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (mimeType.startsWith("application/vnd.openxmlformats-officedocument.")) {
    return buffer.length >= 4 && buffer[0] === 80 && buffer[1] === 75 && buffer[2] === 3 && buffer[3] === 4;
  }
  return !buffer.includes(0);
}

function contentDisposition(fileName: string, disposition: "inline" | "attachment") {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function handleGet(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  const url = new URL(request.url);
  const fileId = url.searchParams.get("id");
  if (!fileId) {
    const search = url.searchParams.get("search") ?? "";
    if (search.length > 120) return NextResponse.json({ error: "File search is too long." }, { status: 400, headers });
    return NextResponse.json({ files: listLibraryFiles(database, accountResult.account.id, search) }, { headers });
  }

  const file = getLibraryFile(database, accountResult.account.id, fileId);
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404, headers });
  const download = url.searchParams.get("download") === "1";
  const disposition = !download && previewableMimeTypes.has(file.mimeType) ? "inline" : "attachment";
  return new Response(new Uint8Array(file.content), {
    headers: {
      ...headers,
      "Content-Type": file.mimeType,
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(file.name, disposition),
    },
  });
}

async function handlePost(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  if (!allowGuestRequest(request, "library-upload", 12)) {
    return NextResponse.json({ error: "Too many uploads. Wait a minute and try again." }, { status: 429, headers });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_TOTAL_SIZE + 100_000) {
    return NextResponse.json({ error: "The selected files exceed the 50 MB upload limit." }, { status: 413, headers });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The upload could not be read." }, { status: 400, headers });
  }
  const files = form.getAll("files");
  if (!files.length || files.some((entry) => !(entry instanceof File))) {
    return NextResponse.json({ error: "Choose one or more files to upload." }, { status: 400, headers });
  }
  if (files.length > MAX_FILES_PER_UPLOAD) {
    return NextResponse.json({ error: `Upload up to ${MAX_FILES_PER_UPLOAD} files at a time.` }, { status: 400, headers });
  }
  const selectedFiles = files as File[];
  const totalSize = selectedFiles.reduce((total, file) => total + file.size, 0);
  if (totalSize > MAX_TOTAL_SIZE) return NextResponse.json({ error: "The selected files exceed the 50 MB upload limit." }, { status: 413, headers });

  const pendingFiles: Array<LibraryFileMetadata & { userId: string; content: Buffer }> = [];
  for (const file of selectedFiles) {
    if (!file.size) return NextResponse.json({ error: `${sanitizedFileName(file.name) || "A file"} is empty.` }, { status: 400, headers });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ error: `${sanitizedFileName(file.name)} exceeds the 10 MB per-file limit.` }, { status: 413, headers });
    const name = sanitizedFileName(file.name);
    const extension = name.split(".").pop()?.toLowerCase() ?? "";
    const mimeType = mimeByExtension[extension];
    const legacyCsvMime = mimeType === "text/csv" && file.type === "application/vnd.ms-excel";
    if (!name || !mimeType || (file.type && file.type !== "application/octet-stream" && file.type !== mimeType && !legacyCsvMime)) {
      return NextResponse.json({ error: `${name || "A selected file"} has an unsupported type. Upload PDF, TXT, DOCX, CSV, XLSX, PNG, JPG, JPEG, or WEBP.` }, { status: 415, headers });
    }
    const content = Buffer.from(await file.arrayBuffer());
    if (!matchesFileSignature(mimeType, content)) {
      return NextResponse.json({ error: `${name} does not match its file type or is not a supported readable file.` }, { status: 415, headers });
    }
    pendingFiles.push({
      id: createUuid(),
      userId: accountResult.account.id,
      name,
      mimeType,
      size: content.length,
      content,
      createdAt: new Date().toISOString(),
    });
  }
  const saved = saveLibraryFiles(database, pendingFiles);
  return NextResponse.json({ files: saved }, { status: 201, headers });
}

async function handleDelete(request: Request) {
  const accountResult = await getAccount();
  if (accountResult.response) return accountResult.response;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid file delete request." }, { status: 400, headers });
  }
  const parsed = z.object({ id: z.string().trim().min(1).max(160) }).safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Provide a valid file ID." }, { status: 400, headers });
  if (!deleteLibraryFile(database, accountResult.account.id, parsed.data.id)) {
    return NextResponse.json({ error: "File not found." }, { status: 404, headers });
  }
  return NextResponse.json({ deleted: true }, { headers });
}

export const GET = withApiErrors(handleGet);
export const POST = withApiErrors(handlePost);
export const DELETE = withApiErrors(handleDelete);
