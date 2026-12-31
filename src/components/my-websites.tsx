"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, Copy, FolderOpen, LoaderCircle, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { createUuid } from "@/lib/uuid";
import { deleteTemporaryWebsite, listTemporaryWebsites, saveTemporaryWebsite } from "@/lib/guest-website-store";
import type { WebsiteProject } from "@/lib/web-builder/project";

type WebsiteEntry = { project: WebsiteProject; saved: boolean };

export function MyWebsites() {
  const [entries, setEntries] = useState<WebsiteEntry[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const accountResponse = await fetch("/api/account/session", { cache: "no-store" });
        const account = accountResponse.ok ? await accountResponse.json() as { authenticated?: boolean; account?: { id?: string } } : {};
        const signedIn = account.authenticated === true;
        const signedInAccountId = typeof account.account?.id === "string" ? account.account.id : null;
        if (!active) return;
        setAuthenticated(signedIn);
        setAccountId(signedInAccountId);
        let saved: WebsiteProject[] = [];
        if (signedIn) {
          const response = await fetch("/api/websites", { cache: "no-store" });
          const data = await response.json() as { projects?: WebsiteProject[]; error?: string };
          if (!response.ok) throw new Error(data.error || "Could not load your saved websites.");
          saved = data.projects ?? [];
        }
        const savedIds = new Set(saved.map((project) => project.id));
        const temporary = (signedIn
          ? signedInAccountId ? listTemporaryWebsites(signedInAccountId) : []
          : listTemporaryWebsites()).filter((project) => !savedIds.has(project.id));
        if (active) setEntries([
          ...saved.map((project) => ({ project, saved: true })),
          ...temporary.map((project) => ({ project, saved: false })),
        ]);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load your websites.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function replaceEntry(project: WebsiteProject, saved: boolean) {
    if (!authenticated || accountId) saveTemporaryWebsite(project, authenticated ? accountId : null);
    setEntries((current) => [
      { project, saved },
      ...current.filter((entry) => entry.project.id !== project.id),
    ]);
  }

  async function rename(entry: WebsiteEntry) {
    const name = editingName.trim();
    if (!name || name.length > 80) {
      setError("Enter a project name between 1 and 80 characters.");
      return;
    }
    const project = { ...entry.project, name, updatedAt: new Date().toISOString() };
    setBusyId(entry.project.id);
    setError("");
    try {
      if (entry.saved) {
        const response = await fetch("/api/websites", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(project),
        });
        const data = await response.json() as { project?: WebsiteProject; error?: string };
        if (!response.ok || !data.project) throw new Error(data.error || "Could not rename the website.");
        replaceEntry(data.project, true);
      } else replaceEntry(project, false);
      setEditingId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rename the website.");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(entry: WebsiteEntry) {
    const now = new Date().toISOString();
    const duplicateProject: WebsiteProject = {
      ...entry.project,
      id: createUuid(),
      name: `${entry.project.name} copy`.slice(0, 80),
      createdAt: now,
      updatedAt: now,
    };
    setBusyId(entry.project.id);
    setError("");
    try {
      if (entry.saved && authenticated) {
        const response = await fetch("/api/websites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(duplicateProject),
        });
        const data = await response.json() as { project?: WebsiteProject; error?: string };
        if (!response.ok || !data.project) throw new Error(data.error || "Could not duplicate the website.");
        replaceEntry(data.project, true);
      } else replaceEntry(duplicateProject, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not duplicate the website.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(entry: WebsiteEntry) {
    if (deletingId !== entry.project.id) {
      setDeletingId(entry.project.id);
      return;
    }
    setBusyId(entry.project.id);
    setError("");
    try {
      if (entry.saved) {
        const response = await fetch("/api/websites", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: entry.project.id }),
        });
        const data = await response.json() as { error?: string };
        if (!response.ok) throw new Error(data.error || "Could not delete the website.");
      }
      if (!authenticated || accountId) deleteTemporaryWebsite(entry.project.id, authenticated ? accountId : null);
      setEntries((current) => current.filter((item) => item.project.id !== entry.project.id));
      setDeletingId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the website.");
    } finally {
      setBusyId(null);
    }
  }

  return <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><FolderOpen size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">PROJECT LIBRARY</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">My Websites</h1></div></div>
      <Link href="/app/web-builder" className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200"><Plus size={15} />Create website</Link>
    </header>

    {!authenticated && <div className="rounded-xl border border-violet-200/10 bg-violet-200/[.04] px-4 py-3 text-[11px] leading-5 text-violet-50/65">Guest websites are temporary and held only in this browser session. Sign in with Google to save private projects to your account.</div>}
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}

    {loading ? <div className="glass flex min-h-40 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading websites...</div> : entries.length === 0 ? <div className="glass flex min-h-72 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-14 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><FolderOpen size={22} /></span><h2 className="mt-4 text-sm font-semibold text-white">Your project space is ready</h2><p className="mt-2 max-w-sm text-xs leading-5 text-white/45">Generate your first website and it will appear here. You can reopen, rename, duplicate, and manage projects from this workspace.</p><Link href="/app/web-builder" className="mt-5 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={14} />Start building</Link></div> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => <article key={entry.project.id} className="glass flex min-h-52 flex-col rounded-2xl border border-white/[.07] p-4 transition hover:border-violet-200/15">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1">{editingId === entry.project.id ? <div className="flex gap-1.5"><input autoFocus value={editingName} onChange={(event) => setEditingName(event.target.value)} maxLength={80} aria-label="New project name" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-xs text-white outline-none focus:border-violet-200/30" /><button type="button" onClick={() => void rename(entry)} disabled={busyId === entry.project.id} aria-label="Save project name" className="rounded-lg bg-violet-300/15 p-2 text-violet-100 hover:bg-violet-300/25 disabled:opacity-40"><Save size={13} /></button><button type="button" onClick={() => setEditingId(null)} aria-label="Cancel rename" className="rounded-lg p-2 text-white/40 hover:bg-white/[.05]"><X size={13} /></button></div> : <h2 className="truncate text-sm font-semibold text-white">{entry.project.name}</h2>}</div>
          <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] ${entry.saved ? "border-emerald-200/10 bg-emerald-200/[.04] text-emerald-100/65" : "border-white/10 bg-white/[.03] text-white/40"}`}>{entry.saved ? "Saved" : "Session"}</span></div>
        <p className="mt-2 line-clamp-2 min-h-9 text-[11px] leading-[18px] text-white/45">{entry.project.summary}</p>
        <p className="mt-2 truncate font-mono text-[9px] text-white/25">{entry.project.files.filter((file) => file.path.startsWith("src/")).length} source files · Updated {new Date(entry.project.updatedAt).toLocaleDateString()}</p>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
          <Link href={`/app/web-builder?project=${encodeURIComponent(entry.project.id)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-300 px-2.5 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200">Open <ArrowUpRight size={12} /></Link>
          <button type="button" onClick={() => { setEditingId(entry.project.id); setEditingName(entry.project.name); setDeletingId(null); }} aria-label={`Rename ${entry.project.name}`} className="grid size-8 place-items-center rounded-lg text-white/45 hover:bg-white/[.06] hover:text-white"><Pencil size={13} /></button>
          <button type="button" onClick={() => void duplicate(entry)} disabled={busyId === entry.project.id} aria-label={`Duplicate ${entry.project.name}`} className="grid size-8 place-items-center rounded-lg text-white/45 hover:bg-white/[.06] hover:text-white disabled:opacity-40">{busyId === entry.project.id ? <LoaderCircle size={13} className="animate-spin" /> : <Copy size={13} />}</button>
          <button type="button" onClick={() => void remove(entry)} disabled={busyId === entry.project.id} aria-label={deletingId === entry.project.id ? `Confirm delete ${entry.project.name}` : `Delete ${entry.project.name}`} className={`ml-auto inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[10px] transition ${deletingId === entry.project.id ? "bg-rose-400/15 text-rose-100" : "text-white/35 hover:bg-rose-300/[.08] hover:text-rose-100"} disabled:opacity-40`}>{deletingId === entry.project.id ? "Confirm delete" : <Trash2 size={13} />}</button>
          {deletingId === entry.project.id && <button type="button" onClick={() => setDeletingId(null)} className="h-8 rounded-lg px-2 text-[10px] text-white/40 hover:text-white">Cancel</button>}
        </div>
      </article>)}
    </div>}
  </div>;
}
