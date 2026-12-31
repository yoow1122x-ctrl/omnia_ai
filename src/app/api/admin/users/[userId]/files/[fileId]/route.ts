import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { recordAdminEvent } from "@/lib/admin-data";
import { database } from "@/lib/database";
import { withApiErrors } from "@/lib/api-errors";
import { getLibraryFile } from "@/lib/library-file-store";

type RouteContext = { params: Promise<{ userId: string; fileId: string }> };
const idSchema = z.string().trim().min(1).max(160);

function contentDisposition(fileName: string) {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

async function handleGet(_request: Request, context: RouteContext) {
  const authorization = await requireAdmin();
  if (!authorization.admin) return authorization.response;
  const { userId: rawUserId, fileId: rawFileId } = await context.params;
  const userId = idSchema.safeParse(rawUserId);
  const fileId = idSchema.safeParse(rawFileId);
  if (!userId.success || !fileId.success) return NextResponse.json({ error: "Invalid file request." }, { status: 400 });

  recordAdminEvent(database, {
    actorId: authorization.admin.id,
    actorEmail: authorization.admin.email,
    targetId: userId.data,
    action: "viewed_library_file",
    detail: { fileId: fileId.data },
  });
  const file = getLibraryFile(database, userId.data, fileId.data);
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": file.mimeType,
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition(file.name),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const GET = withApiErrors(handleGet);
