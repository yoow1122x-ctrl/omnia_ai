"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Eye, FileText, FolderOpen, LoaderCircle, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import type { WorkspaceDocument } from "@/lib/workspace-document-store";

type DocumentFields = Pick<WorkspaceDocument, "title" | "content" | "folder">;
type DocumentsResponse = { document?: WorkspaceDocument; documents?: WorkspaceDocument[]; error?: string };
const emptyFields: DocumentFields = { title: "", content: "", folder: "" };

async function readResponse(response: Response): Promise<DocumentsResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`The Documents service returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as DocumentsResponse;
  } catch {
    throw new Error("The Documents service returned invalid JSON.");
  }
}

export function DocumentsWorkspace() {
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [search, setSearch] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [editorActive, setEditorActive] = useState(false);
  const [fields, setFields] = useState<DocumentFields>(emptyFields);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sessionResponse = await fetch("/api/account/session", { cache: "no-store" });
        if (!sessionResponse.ok) throw new Error("Account status could not be loaded.");
        const sessionData = await sessionResponse.json() as { authenticated?: boolean };
        if (!active) return;
        if (!sessionData.authenticated) {
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        const response = await fetch("/api/documents", { cache: "no-store" });
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error || "Your documents could not be loaded.");
        if (active) setDocuments(data.documents ?? []);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Your documents could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const folders = useMemo(() => [...new Set(documents.map((document) => document.folder).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right)), [documents]);

  const visibleDocuments = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return documents.filter((document) => {
      const matchesSearch = !term || document.title.toLocaleLowerCase().includes(term) ||
        document.content.toLocaleLowerCase().includes(term) || document.folder.toLocaleLowerCase().includes(term);
      const matchesFolder = selectedFolder === null || document.folder === selectedFolder;
      return matchesSearch && matchesFolder;
    });
  }, [documents, search, selectedFolder]);

  function canLeaveEditor() {
    return !dirty || window.confirm("Discard your unsaved document changes?");
  }

  function createDocument() {
    if (!canLeaveEditor()) return;
    setSelectedId("");
    setFields(emptyFields);
    setEditorActive(true);
    setDirty(false);
    setPreview(false);
    setError("");
    setNotice("");
  }

  function openDocument(document: WorkspaceDocument) {
    if (document.id === selectedId || !canLeaveEditor()) return;
    setSelectedId(document.id);
    setFields({ title: document.title, content: document.content, folder: document.folder });
    setEditorActive(true);
    setDirty(false);
    setPreview(false);
    setError("");
    setNotice("");
  }

  function updateFields(next: Partial<DocumentFields>) {
    setFields((current) => ({ ...current, ...next }));
    setDirty(true);
    setNotice("");
  }

  async function saveDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const creating = !selectedId;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/documents", {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating ? fields : { id: selectedId, ...fields }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.document) throw new Error(data.error || "The document could not be saved.");
      const saved = data.document;
      setDocuments((current) => [saved, ...current.filter((document) => document.id !== saved.id)]
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
      setSelectedId(saved.id);
      setFields({ title: saved.title, content: saved.content, folder: saved.folder });
      setDirty(false);
      setNotice(creating ? "Document created and saved." : "Document changes saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The document could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteDocument(document: WorkspaceDocument) {
    const isSelected = selectedId === document.id;
    const warning = isSelected && dirty
      ? `Delete "${document.title}" and discard its unsaved changes? This cannot be undone.`
      : `Permanently delete "${document.title}"? This cannot be undone.`;
    if (!window.confirm(warning)) return;
    setDeletingId(document.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/documents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: document.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The document could not be deleted.");
      setDocuments((current) => current.filter((entry) => entry.id !== document.id));
      if (isSelected) {
        setSelectedId("");
        setFields(emptyFields);
        setEditorActive(false);
        setDirty(false);
      }
      setNotice("Document deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The document could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  return <div className="mx-auto w-full max-w-[1450px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><FileText size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">Documents</h1></div></div>
      {authenticated && <button type="button" onClick={createDocument} className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200"><Plus size={15} />New document</button>}
    </header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

    {!authenticated && !loading && <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><FileText size={20} /></span><h2 className="mt-4 text-sm font-semibold text-white">Sign in to save private documents</h2><p className="mt-2 max-w-md text-xs leading-5 text-white/45">Your documents are stored with your account and are only available to you.</p><button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/documents" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button></section>}

    {loading ? <div className="glass flex min-h-64 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading documents...</div> : authenticated && <div className="grid min-h-[min(74vh,760px)] gap-4 xl:grid-cols-[310px_minmax(0,1fr)]">
      <aside className="glass flex min-h-64 flex-col rounded-2xl border border-white/[.07] p-3">
        <label className="relative block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or content" aria-label="Search documents" className="h-10 w-full rounded-xl border border-white/[.08] bg-white/[.025] pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-violet-200/25" /></label>
        <label className="mt-2 flex h-9 items-center gap-2 rounded-lg border border-white/[.06] px-2.5 text-[10px] text-white/40"><FolderOpen size={13} /><span className="sr-only">Filter folder</span><select value={selectedFolder === null ? "*" : JSON.stringify(selectedFolder)} onChange={(event) => setSelectedFolder(event.target.value === "*" ? null : JSON.parse(event.target.value) as string)} className="min-w-0 flex-1 bg-transparent text-[10px] text-white/55 outline-none"><option value="*" className="bg-[#17121f]">All folders</option><option value='""' className="bg-[#17121f]">Unfiled</option>{folders.map((folder) => <option key={folder} value={JSON.stringify(folder)} className="bg-[#17121f]">{folder}</option>)}</select><span className="text-white/25">{visibleDocuments.length}</span></label>
        <div className="mt-3 flex-1 space-y-1 overflow-y-auto">
          {visibleDocuments.map((document) => <div key={document.id} className={`group flex items-start gap-2 rounded-xl border p-2.5 transition ${selectedId === document.id ? "border-violet-200/20 bg-violet-200/[.05]" : "border-transparent hover:border-white/[.06] hover:bg-white/[.02]"}`}><button type="button" onClick={() => openDocument(document)} className="min-w-0 flex-1 text-left"><span className="block truncate text-[11px] font-medium text-white/75">{document.title}</span><span className="mt-1 block line-clamp-2 break-words text-[9px] leading-4 text-white/35">{document.content || "No content yet."}</span><span className="mt-1.5 flex items-center gap-1.5 text-[9px] text-white/25"><FolderOpen size={10} />{document.folder || "Unfiled"}<span className="ml-auto">{new Date(document.updatedAt).toLocaleDateString()}</span></span></button><button type="button" onClick={() => void deleteDocument(document)} disabled={deletingId === document.id} aria-label={`Delete ${document.title}`} className="grid size-7 shrink-0 place-items-center rounded-md text-white/25 opacity-70 hover:bg-rose-100/[.06] hover:text-rose-100 disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100">{deletingId === document.id ? <LoaderCircle size={12} className="animate-spin" /> : <Trash2 size={12} />}</button></div>)}
          {!visibleDocuments.length && <div className="flex min-h-36 flex-col items-center justify-center px-3 text-center"><FileText size={18} className="text-white/25" /><p className="mt-2 text-[10px] text-white/45">{search || selectedFolder !== null ? "No documents match these filters." : "Your documents will appear here."}</p>{!documents.length && <button type="button" onClick={createDocument} className="mt-3 inline-flex items-center gap-1.5 text-[10px] text-violet-100/75 hover:text-violet-50"><Plus size={12} />Create a document</button>}</div>}
        </div>
      </aside>

      <section className="glass flex min-h-[520px] min-w-0 flex-col rounded-2xl border border-white/[.07] p-3 sm:p-5">
        {!editorActive ? <div className="flex flex-1 flex-col items-center justify-center text-center"><FileText size={24} className="text-violet-200/45" /><h2 className="mt-3 text-sm font-medium text-white/75">A quiet place for your notes</h2><p className="mt-1 max-w-sm text-[10px] leading-5 text-white/35">Select a document or create one. Organize documents using folders and write in Markdown.</p><button type="button" onClick={createDocument} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl border border-violet-200/15 bg-violet-200/[.05] px-3 text-[10px] text-violet-100/80 hover:bg-violet-200/[.09]"><Plus size={13} />Create a document</button></div>
          : <form onSubmit={(event) => void saveDocument(event)} className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[.07] pb-3"><div className="flex items-center gap-2 text-[9px] text-white/35"><Pencil size={12} />{selectedId ? "Editing saved document" : "New document"}{dirty && <span className="text-amber-100/60">· Unsaved changes</span>}</div><div className="flex items-center gap-1.5"><button type="button" onClick={() => setPreview((current) => !current)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[10px] ${preview ? "border-violet-200/20 bg-violet-200/[.06] text-violet-100/80" : "border-white/[.08] text-white/50 hover:bg-white/[.04]"}`}><Eye size={12} />{preview ? "Edit" : "Preview"}</button><button type="submit" disabled={saving || !dirty || !fields.title.trim()} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-300 px-2.5 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-45">{saving ? <LoaderCircle size={12} className="animate-spin" /> : <Save size={12} />}{saving ? "Saving" : "Save"}</button></div></div>
            <div className="grid gap-2 border-b border-white/[.06] py-3 sm:grid-cols-[minmax(0,1fr)_220px]"><label className="sr-only" htmlFor="document-title">Document title</label><input id="document-title" required maxLength={160} value={fields.title} onChange={(event) => updateFields({ title: event.target.value })} placeholder="Untitled document" className="min-w-0 bg-transparent text-sm font-medium text-white outline-none placeholder:text-white/25" /><label className="flex items-center gap-2 rounded-lg border border-white/[.06] px-2.5"><FolderOpen size={12} className="shrink-0 text-white/30" /><span className="sr-only">Folder name</span><input maxLength={80} value={fields.folder} onChange={(event) => updateFields({ folder: event.target.value })} placeholder="Folder (optional)" className="min-w-0 flex-1 bg-transparent py-2 text-[10px] text-white/65 outline-none placeholder:text-white/25" /></label></div>
            {preview ? <div className="markdown-body min-h-0 flex-1 overflow-y-auto py-4 text-xs leading-6 text-white/75"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" className="text-violet-200 underline decoration-violet-200/30 underline-offset-2" />, h1: ({ ...props }) => <h1 {...props} className="mb-3 mt-5 text-xl font-semibold text-white" />, h2: ({ ...props }) => <h2 {...props} className="mb-2 mt-4 text-lg font-semibold text-white" />, h3: ({ ...props }) => <h3 {...props} className="mb-2 mt-4 text-base font-semibold text-white" />, p: ({ ...props }) => <p {...props} className="my-3 whitespace-pre-wrap" />, ul: ({ ...props }) => <ul {...props} className="my-3 list-disc space-y-1 pl-5" />, ol: ({ ...props }) => <ol {...props} className="my-3 list-decimal space-y-1 pl-5" />, blockquote: ({ ...props }) => <blockquote {...props} className="my-3 border-l-2 border-violet-200/25 pl-3 text-white/55" />, pre: ({ ...props }) => <pre {...props} className="my-3 overflow-x-auto rounded-lg border border-white/[.07] bg-black/20 p-3 text-[10px] leading-5" />, code: ({ ...props }) => <code {...props} className="rounded bg-white/[.06] px-1 py-0.5 text-[.9em] text-violet-100/80" /> }}>{fields.content || "Nothing to preview yet."}</ReactMarkdown></div>
              : <textarea aria-label="Document content in Markdown" maxLength={100_000} value={fields.content} onChange={(event) => updateFields({ content: event.target.value })} placeholder={"Start writing... Markdown is supported.\n\n# A heading\n\n- A note\n- Another note"} className="min-h-0 flex-1 resize-none bg-transparent py-4 text-xs leading-6 text-white/75 outline-none placeholder:text-white/25" />}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.06] pt-2 text-[9px] text-white/25"><span>{fields.content.length.toLocaleString()} / 100,000 characters · Markdown supported</span>{selectedId && <span>Last saved {new Date(documents.find((document) => document.id === selectedId)?.updatedAt ?? "").toLocaleString()}</span>}</div>
          </form>}
      </section>
    </div>}
  </div>;
}
