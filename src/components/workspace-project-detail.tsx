"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { ArrowLeft, ArrowRight, FileText, FolderKanban, LoaderCircle, MessageSquareText, Paperclip, Trash2, Upload, X } from "lucide-react";
import type { LibraryFileMetadata } from "@/lib/library-file-store";
import type { WorkspaceProject } from "@/lib/workspace-project-store";

type Section = "overview" | "files";
type ProjectResponse = { project?: WorkspaceProject; error?: string };
type FilesResponse = { files?: Array<LibraryFileMetadata & { addedAt: string }>; error?: string };
type UploadResponse = { files?: LibraryFileMetadata[]; error?: string };

async function readResponse<T extends { error?: string }>(response: Response, fallback: string): Promise<T> {
  let data: T;
  try {
    data = await response.json() as T;
  } catch {
    throw new Error(`The Projects service returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function WorkspaceProjectDetail({ projectId, section }: { projectId: string; section: Section }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [project, setProject] = useState<WorkspaceProject | null>(null);
  const [files, setFiles] = useState<Array<LibraryFileMetadata & { addedAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [filesLoading, setFilesLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setFilesLoading(section === "files");
      setError("");
      setAuthRequired(false);
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, { cache: "no-store" });
        if (response.status === 401 && active) setAuthRequired(true);
        const data = await readResponse<ProjectResponse>(response, "The project could not be loaded.");
        if (!data.project) throw new Error("The Projects service returned no project.");
        if (active) setProject(data.project);
        if (section === "files") {
          const filesResponse = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, { cache: "no-store" });
          const filesData = await readResponse<FilesResponse>(filesResponse, "Project files could not be loaded.");
          if (active) setFiles(filesData.files ?? []);
        }
      } catch (reason) {
        console.error("Project workspace could not be loaded.", reason);
        if (active) setError(reason instanceof Error ? reason.message : "Project workspace could not be loaded.");
      } finally {
        if (active) {
          setLoading(false);
          setFilesLoading(false);
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [projectId, section]);

  async function uploadFile(file: File) {
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("files", file);
      const uploadResponse = await fetch("/api/library", { method: "POST", body: form });
      const uploadData = await readResponse<UploadResponse>(uploadResponse, "The file could not be uploaded.");
      const uploadedFile = uploadData.files?.[0];
      if (!uploadedFile) throw new Error("The Library service returned no uploaded file.");

      const linkResponse = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: uploadedFile.id }),
      });
      let linkData: FilesResponse;
      try {
        linkData = await readResponse<FilesResponse>(linkResponse, "The file could not be attached.");
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "The file could not be attached.";
        throw new Error(`${uploadedFile.name} was uploaded to your Library but could not be attached to this project: ${message}`);
      }
      setFiles(linkData.files ?? []);
      setNotice(`${uploadedFile.name} was uploaded and added to this project.`);
    } catch (reason) {
      console.error("Project file upload or linking failed.", reason);
      setError(reason instanceof Error ? reason.message : "The file could not be added to this project.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function removeFile(file: LibraryFileMetadata) {
    setRemovingId(file.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: file.id }),
      });
      const data = await readResponse<FilesResponse>(response, "The file could not be removed from this project.");
      setFiles(data.files ?? []);
      setNotice(`${file.name} was removed from this project. It remains in your Library.`);
    } catch (reason) {
      console.error("Project file could not be detached.", reason);
      setError(reason instanceof Error ? reason.message : "The file could not be removed from this project.");
    } finally {
      setRemovingId("");
    }
  }

  const projectPrompt = project
    ? [`Help me work on the project "${project.name}".`, project.description && `Project description: ${project.description}`, project.instructions && `Project instructions: ${project.instructions}`].filter(Boolean).join("\n").slice(0, 2000)
    : "";

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5">
      <Link href="/app/projects" className="inline-flex w-fit items-center gap-2 rounded-lg px-1 py-1 text-[10px] text-white/45 transition hover:text-white/80"><ArrowLeft size={13} />Projects</Link>

      {loading ? <div className="glass flex min-h-52 items-center justify-center gap-2 rounded-2xl text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading project...</div> : !project ? (
        <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl px-5 text-center">
          <FolderKanban size={22} className="text-orange-100/70" />
          <h1 className="mt-4 text-base font-semibold text-white">Project unavailable</h1>
          <p className="mt-2 max-w-md text-xs leading-5 text-white/45">{error || "This project may have been removed or belongs to another account."}</p>
          {authRequired && <button type="button" onClick={() => void signIn("google", { callbackUrl: `/app/projects/${encodeURIComponent(projectId)}` })} className="mt-4 rounded-xl bg-orange-100 px-4 py-2.5 text-[10px] font-semibold text-[#201711]">Continue with Google</button>}
          {!authRequired && <Link href="/app/projects" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[10px] text-white/70">Return to projects <ArrowRight size={12} /></Link>}
        </section>
      ) : (
        <>
          <header className="project-detail-hero relative overflow-hidden rounded-[24px] border border-white/[.1] p-5 sm:p-7">
            <div className="relative z-10 max-w-2xl">
              <p className="text-[9px] font-semibold uppercase tracking-[.19em] text-orange-100/70">Project workspace</p>
              <h1 className="mt-3 text-[26px] font-semibold tracking-[-.04em] sm:text-[34px]">{project.name}</h1>
              <p className="mt-2 max-w-xl whitespace-pre-wrap text-[11px] leading-5 text-white/55">{project.description || "No project description has been added."}</p>
              <p className="mt-4 text-[9px] text-white/35">Created {new Date(project.createdAt).toLocaleDateString()} <span className="mx-1.5 text-white/20">·</span> Updated {new Date(project.updatedAt).toLocaleDateString()}</p>
            </div>
            <span aria-hidden="true" className="pointer-events-none absolute -right-5 top-1/2 hidden size-36 -translate-y-1/2 rounded-full border border-orange-100/10 shadow-[0_0_0_28px_rgba(255,181,122,.025),0_0_0_58px_rgba(105,159,252,.02)] sm:block" />
          </header>

          <nav aria-label="Project sections" className="flex gap-2 border-b border-white/[.08]">
            <Link href={`/app/projects/${encodeURIComponent(projectId)}`} aria-current={section === "overview" ? "page" : undefined} className={`project-tab ${section === "overview" ? "project-tab--active" : ""}`}>Overview</Link>
            <Link href={`/app/projects/${encodeURIComponent(projectId)}/files`} aria-current={section === "files" ? "page" : undefined} className={`project-tab ${section === "files" ? "project-tab--active" : ""}`}>Files <span className="ml-1 text-[9px] text-white/35">{files.length || ""}</span></Link>
          </nav>

          {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-200/15 bg-rose-100/[.04] px-3 py-2.5 text-[10px] leading-4 text-rose-100/80"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
          {notice && <p role="status" className="rounded-xl border border-sky-200/15 bg-sky-100/[.035] px-3 py-2.5 text-[10px] text-sky-100/75">{notice}</p>}

          {section === "overview" ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,.68fr)]">
              <section className="glass rounded-2xl border border-white/[.08] p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-white/35">Project guidance</p><h2 className="mt-1 text-sm font-semibold text-white/90">Instructions</h2></div><FileText size={15} className="text-orange-100/70" /></div>
                <p className="mt-4 min-h-16 whitespace-pre-wrap text-[11px] leading-5 text-white/60">{project.instructions || "Add instructions from the project library to give this work a shared context."}</p>
                <Link href={`/app/projects?edit=${encodeURIComponent(project.id)}`} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/[.1] px-3 text-[10px] text-white/65 transition hover:bg-white/[.05]">Edit project details <ArrowRight size={12} /></Link>
              </section>
              <section className="glass rounded-2xl border border-white/[.08] p-4 sm:p-5">
                <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-white/35">Continue the work</p>
                <h2 className="mt-1 text-sm font-semibold text-white/90">Ask OMNIA</h2>
                <p className="mt-2 text-[10px] leading-5 text-white/45">Start a chat with this project’s description and instructions included in the prompt.</p>
                <Link href={`/app/chat?mode=general&prompt=${encodeURIComponent(projectPrompt)}`} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffd0a5] to-[#ff9f68] px-3 text-[10px] font-semibold text-[#17131a] transition hover:brightness-110"><MessageSquareText size={13} />Start project chat</Link>
              </section>
              <section className="glass rounded-2xl border border-white/[.08] p-4 sm:col-span-2 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-white/35">Project resources</p><h2 className="mt-1 text-sm font-semibold text-white/90">Files</h2></div>
                  <Link href={`/app/projects/${encodeURIComponent(projectId)}/files`} className="inline-flex items-center gap-1.5 text-[10px] text-orange-100/80 hover:text-orange-50">Open project files <ArrowRight size={12} /></Link>
                </div>
                {filesLoading ? <p className="mt-4 flex items-center gap-2 text-[10px] text-white/40"><LoaderCircle size={13} className="animate-spin" />Loading project files...</p> : files.length ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {files.slice(0, 4).map((file) => <a key={file.id} href={`/api/library?id=${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 rounded-xl border border-white/[.07] bg-white/[.025] p-3 transition hover:border-sky-200/20"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sky-200/[.07] text-sky-100"><FileText size={14} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[10px] text-white/75">{file.name}</span><span className="mt-1 block text-[9px] text-white/35">{formatFileSize(file.size)}</span></span></a>)}
                  </div>
                ) : <p className="mt-3 text-[10px] text-white/40">No files are attached to this project yet.</p>}
              </section>
            </div>
          ) : (
            <section className="glass rounded-2xl border border-white/[.08] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div><p className="text-[9px] font-semibold uppercase tracking-[.16em] text-white/35">Project resources</p><h2 className="mt-1 text-base font-semibold">Project files</h2><p className="mt-1 text-[10px] text-white/40">Files are also retained in your personal Library.</p></div>
                <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffd0a5] to-[#ff9f68] px-3.5 text-[10px] font-semibold text-[#17131a] transition hover:brightness-110 ${uploading ? "pointer-events-none opacity-55" : ""}`}>
                  {uploading ? <LoaderCircle size={14} className="animate-spin" /> : <Upload size={14} />}{uploading ? "Uploading..." : "Add file"}
                  <input ref={fileInput} type="file" className="sr-only" accept=".pdf,.txt,.docx,.csv,.xlsx,.png,.jpg,.jpeg,.webp" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFile(file); }} />
                </label>
              </div>
              {filesLoading ? <div className="flex min-h-44 items-center justify-center gap-2 text-xs text-white/45"><LoaderCircle size={15} className="animate-spin" />Loading project files...</div> : files.length ? (
                <div className="mt-5 divide-y divide-white/[.07]">
                  {files.map((file) => (
                    <article key={file.id} className="flex min-w-0 items-center gap-3 py-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[.08] bg-white/[.04] text-sky-100"><FileText size={15} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-medium text-white/80">{file.name}</span><span className="mt-1 block text-[9px] text-white/35">{file.mimeType} · {formatFileSize(file.size)} · Added {new Date(file.addedAt).toLocaleDateString()}</span></span>
                      <a href={`/api/library?id=${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer" aria-label={`Open ${file.name}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-white/45 transition hover:bg-white/[.06] hover:text-white"><ArrowRight size={14} /></a>
                      <button type="button" onClick={() => void removeFile(file)} disabled={removingId === file.id} aria-label={`Remove ${file.name} from project`} className="grid size-9 shrink-0 place-items-center rounded-lg text-white/35 transition hover:bg-rose-200/[.07] hover:text-rose-100 disabled:opacity-40">{removingId === file.id ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}</button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mt-5 flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[.1] px-4 text-center">
                  <Paperclip size={18} className="text-white/35" />
                  <p className="mt-3 text-[11px] font-medium text-white/70">No project files yet</p>
                  <p className="mt-1 max-w-xs text-[10px] leading-4 text-white/40">Add a PDF, document, spreadsheet, or image. Uploaded files remain available in your Library.</p>
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl border border-white/[.12] px-3 text-[10px] text-white/70 transition hover:bg-white/[.05] disabled:opacity-40"><Upload size={13} />Choose a file</button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
