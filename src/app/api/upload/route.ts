import { NextResponse } from "next/server";
import { createRequire } from "node:module";
import { allowGuestRequest } from "@/lib/ai/guest-rate-limit";
import { withApiErrors } from "@/lib/api-errors";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 100_000;

function decodeText(buffer: Buffer) {
  return buffer.toString("utf8").replace(/\u0000/g, "").slice(0, MAX_EXTRACTED_CHARS);
}

async function handlePost(request: Request) {
  if (!allowGuestRequest(request, "upload", 20)) {
    return NextResponse.json({ error: "Too many uploads. Wait a minute and try again." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The upload could not be read." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "The selected file is empty." }, { status: 400 });
  if (file.size > MAX_FILE_SIZE) return NextResponse.json({ error: "Choose a file smaller than 10 MB." }, { status: 413 });

  const name = file.name;
  const lowerName = name.toLowerCase();
  const supportedMimeTypes = new Set([
    "application/pdf",
    "text/plain",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "image/png",
    "image/jpeg",
    "image/webp",
  ]);
  const supportedExtension = /\.(pdf|txt|csv|docx|xlsx|png|jpe?g|webp)$/i.test(lowerName);
  const genericMimeType = file.type === "" || file.type === "application/octet-stream";
  if (!supportedExtension || (!supportedMimeTypes.has(file.type) && !genericMimeType)) {
    return NextResponse.json({ error: "Unsupported file type. Upload PDF, TXT, DOCX, CSV, XLSX, PNG, JPG, or WEBP." }, { status: 415 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const isImage = /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(lowerName);
    if (isImage) {
      const mimeType = file.type || (lowerName.endsWith(".png") ? "image/png" : /\.jpe?g$/i.test(lowerName) ? "image/jpeg" : "image/webp");
      return NextResponse.json({ name, mimeType, base64: buffer.toString("base64"), text: undefined });
    }

    let text = "";
    if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
      const require = createRequire(import.meta.url);
      const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (input: Buffer) => Promise<{ text?: string }>;
      const parsed = await pdfParse(buffer);
      text = String(parsed.text ?? "").replace(/\u0000/g, "").trim();
    } else if (lowerName.endsWith(".docx") || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const mammoth = await import("mammoth");
      const parsed = await mammoth.extractRawText({ buffer });
      text = parsed.value.trim();
    } else if (lowerName.endsWith(".xlsx") || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(buffer, { type: "buffer" });
      text = workbook.SheetNames.map((sheetName) => `Sheet: ${sheetName}\n${XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName])}`).join("\n\n");
    } else {
      text = decodeText(buffer);
    }
    text = text.slice(0, MAX_EXTRACTED_CHARS).trim();
    if (!text) return NextResponse.json({ error: "No readable text could be extracted. The file may be scanned or encrypted." }, { status: 422 });
    return NextResponse.json({ name, mimeType: file.type || "text/plain", text });
  } catch (error) {
    console.error("File extraction failed", error instanceof Error ? error.message : "Unknown extraction error");
    return NextResponse.json({ error: "The file was uploaded but its content could not be read securely." }, { status: 422 });
  }
}

export const POST = withApiErrors(handlePost);
