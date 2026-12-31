"use client";

import Image from "next/image";
import { signIn } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, FileImage, FileText, FolderOpen, LoaderCircle, Search, Trash2, Upload, X } from "lucide-react";
import type { LibraryFileMetadata } from "@/lib/library-file-store";

type LibraryResponse = { files?: LibraryFileMetadata[]; error?: string; deleted?: boolean };
const allowedTypes = ".pdf,.txt,.csv,.docx,.xlsx,.png,.jpg,.jpeg,.webp";

async function readJson(response: Response): Promise<LibraryResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`The File Library returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as LibraryResponse;
  } catch {
    throw new Error("The File Library returned invalid JSON.");
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(file: LibraryFileMetadata) {
  return file.mimeType.startsWith("image/");
}

export function FileLibrary() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<LibraryFileMetadata[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previewFile, setPreviewFile] = useState<LibraryFileMetadata | null>(null);
  const [previewText, setPreviewText] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    if (authRequired) return;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
        const response = await fetch(`/api/library${query}`, { cache: "no-store", signal: controller.signal });
        const data = await readJson(response);
        if (response.status === 401) {
          if (active) setAuthRequired(true);
          return;
        }
        if (!response.ok) throw new Error(data.error || "Files could not be loaded.");
        if (active) setFiles(data.files ?? []);
      } catch (reason) {
        if (active && !(reason instanceof DOMException && reason.name === "AbortError")) {
          setError(reason instanceof Error ? reason.message : "Files could not be loaded.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, search.trim() ? 200 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [authRequired, refreshVersion, search]);

  async function uploadFiles(selected: FileList | File[]) {
    const pending = Array.from(selected);
    if (!pending.length) return;
    if (pending.length > 5) {
      setError("Upload up to five files at a time.");
      return;
    }
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      pending.forEach((file) => form.append("files", file));
      const response = await fetch("/api/library", { method: "POST", body: form });
      const data = await readJson(response);
      if (response.status === 401) {
        setAuthRequired(true);
        return;
      }
      if (!response.ok) throw new Error(data.error || "The selected files could not be saved.");
      setNotice(`${data.files?.length ?? 0} ${data.files?.length === 1 ? "file" : "files"} saved to your private library.`);
      setRefreshVersion((version) => version + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The selected files could not be saved.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function openPreview(file: LibraryFileMetadata) {
    setPreviewFile(file);
    setPreviewText("");
    setPreviewError("");
    if (file.mimeType !== "text/plain" && file.mimeType !== "text/csv") return;
    setPreviewLoading(true);
    try {
      const response = await fetch(`/api/library?id=${encodeURIComponent(file.id)}`, { cache: "no-store" });
      if (!response.ok) {
        const data = await readJson(response);
        throw new Error(data.error || "File preview could not be loaded.");
      }
      setPreviewText(await response.text());
    } catch (reason) {
      setPreviewError(reason instanceof Error ? reason.message : "File preview could not be loaded.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function deleteFile(file: LibraryFileMetadata) {
    if (!window.confirm(`Permanently delete "${file.name}" from your library?`)) return;
    setDeletingId(file.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: file.id }),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "File could not be deleted.");
      setFiles((current) => current.filter((entry) => entry.id !== file.id));
      if (previewFile?.id === file.id) setPreviewFile(null);
      setNotice("File deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "File could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  if (authRequired) {
    return <section className="glass mx-auto flex min-h-72 max-w-2xl flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center">
      <FolderOpen size={24} className="text-violet-200" />
      <h1 className="mt-4 text-lg font-semibold text-white">Sign in to use your File Library</h1>
      <p className="mt-2 max-w-md text-xs leading-5 text-white/45">Files are stored privately in your account and cannot be accessed by other users.</p>
      <button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/library" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button>
    </section>;
  }

  return <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><FolderOpen size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">PRIVATE WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">File Library</h1></div></div>
      <button type="button" disabled={uploading} onClick={() => inputRef.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200 disabled:opacity-50">{uploading ? <LoaderCircle size={14} className="animate-spin" /> : <Upload size={14} />}{uploading ? "Uploading..." : "Upload files"}</button>
      <input ref={inputRef} type="file" multiple accept={allowedTypes} className="hidden" onChange={(event) => { if (event.currentTarget.files) void uploadFiles(event.currentTarget.files); }} />
    </header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

    <section
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); void uploadFiles(event.dataTransfer.files); }}
      className={`rounded-2xl border border-dashed px-4 py-5 text-center transition ${dragging ? "border-violet-200/45 bg-violet-200/[.06]" : "border-white/10 bg-white/[.015]"}`}
    >
      <p className="text-xs font-medium text-white/70">Drop files here to add them to your library</p>
      <p className="mt-1 text-[10px] text-white/35">PDF, TXT, CSV, DOCX, XLSX, PNG, JPG, JPEG, or WEBP · up to 10 MB per file and 5 files per upload</p>
    </section>

    <label className="relative block max-w-lg"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your files" aria-label="Search files" className="h-10 w-full rounded-xl border border-white/[.08] bg-white/[.025] pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-violet-200/25" /></label>

    {loading ? <div className="glass flex min-h-40 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading files...</div> : files.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {files.map((file) => <article key={file.id} className="glass flex min-h-52 flex-col overflow-hidden rounded-2xl border border-white/[.07] transition hover:border-violet-200/15">
        {isImage(file) ? <button type="button" onClick={() => void openPreview(file)} aria-label={`Preview ${file.name}`} className="flex h-32 items-center justify-center overflow-hidden border-b border-white/[.06] bg-black/15"><Image src={`/api/library?id=${encodeURIComponent(file.id)}`} alt={file.name} width={600} height={300} unoptimized className="h-full w-full object-contain" /></button> : <div className="flex h-32 items-center justify-center border-b border-white/[.06] bg-white/[.015] text-violet-200/60">{file.mimeType === "application/pdf" ? <FileText size={28} /> : <FileImage size={28} />}</div>}
        <div className="flex flex-1 flex-col p-3.5">
          <h2 className="truncate text-xs font-medium text-white/80" title={file.name}>{file.name}</h2>
          <p className="mt-1 text-[9px] text-white/35">{formatBytes(file.size)} · {new Date(file.createdAt).toLocaleDateString()}</p>
          <div className="mt-auto flex items-center gap-1.5 pt-4">
            <button type="button" onClick={() => void openPreview(file)} className="h-8 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/65 hover:bg-white/[.05]">Preview</button>
            <a href={`/api/library?id=${encodeURIComponent(file.id)}&download=1`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/65 hover:bg-white/[.05]"><Download size={12} />Download</a>
            <button type="button" onClick={() => void deleteFile(file)} disabled={deletingId === file.id} aria-label={`Delete ${file.name}`} className="ml-auto grid size-8 place-items-center rounded-lg text-rose-100/60 hover:bg-rose-100/[.06] disabled:opacity-40">{deletingId === file.id ? <LoaderCircle size={13} className="animate-spin" /> : <Trash2 size={13} />}</button>
          </div>
        </div>
      </article>)}
    </div> : <div className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center">
      <FolderOpen size={23} className="text-violet-200/70" />
      <h2 className="mt-4 text-sm font-semibold text-white">{search.trim() ? "No files match your search" : "Your library is empty"}</h2>
      <p className="mt-2 max-w-md text-xs leading-5 text-white/45">{search.trim() ? "Try another filename or file type." : "Uploaded files are stored in your account, and only you can preview, download, or delete them."}</p>
      {!search.trim() && <button type="button" onClick={() => inputRef.current?.click()} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200"><Upload size={13} />Choose files</button>}
    </div>}

    {previewFile && <div role="dialog" aria-modal="true" aria-labelledby="file-preview-title" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewFile(null); }}>
      <section className="glass flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#100b18]">
        <header className="flex items-center gap-3 border-b border-white/[.07] px-4 py-3"><div className="min-w-0 flex-1"><h2 id="file-preview-title" className="truncate text-xs font-medium text-white/80">{previewFile.name}</h2><p className="mt-1 text-[9px] text-white/35">{formatBytes(previewFile.size)} · {previewFile.mimeType}</p></div><a href={`/api/library?id=${encodeURIComponent(previewFile.id)}&download=1`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/65 hover:bg-white/[.05]"><Download size={12} />Download</a><button type="button" onClick={() => setPreviewFile(null)} aria-label="Close preview" className="grid size-8 place-items-center rounded-lg text-white/55 hover:bg-white/[.06]"><X size={15} /></button></header>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {previewLoading ? <div className="flex min-h-64 items-center justify-center gap-2 text-xs text-white/45"><LoaderCircle size={15} className="animate-spin" />Loading preview...</div>
            : previewError ? <p role="alert" className="p-4 text-xs text-rose-100/80">{previewError}</p>
              : isImage(previewFile) ? <div className="flex min-h-64 items-center justify-center"><Image src={`/api/library?id=${encodeURIComponent(previewFile.id)}`} alt={previewFile.name} width={1800} height={1200} unoptimized className="max-h-[72vh] w-auto max-w-full object-contain" /></div>
                : previewFile.mimeType === "application/pdf" ? <iframe title={`Preview ${previewFile.name}`} src={`/api/library?id=${encodeURIComponent(previewFile.id)}`} className="h-[72vh] w-full rounded-lg bg-white" />
                  : previewFile.mimeType === "text/plain" || previewFile.mimeType === "text/csv" ? <pre className="max-h-[72vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/20 p-4 font-mono text-[11px] leading-5 text-white/75">{previewText}</pre>
                    : <div className="flex min-h-64 flex-col items-center justify-center text-center"><FileText size={24} className="text-violet-200/70" /><p className="mt-3 text-xs text-white/60">This file type cannot be previewed in the browser.</p><p className="mt-1 text-[10px] text-white/35">Download it to open it in a compatible application.</p></div>}
        </div>
      </section>
    </div>}
  </div>;
}
