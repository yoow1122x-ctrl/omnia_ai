"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { AlertTriangle, FolderKanban, LoaderCircle, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { WorkspaceProject } from "@/lib/workspace-project-store";

type ProjectFields = Pick<WorkspaceProject, "name" | "description" | "instructions">;
type ProjectResponse = { project?: WorkspaceProject; projects?: WorkspaceProject[]; error?: string };
const blankFields: ProjectFields = { name: "", description: "", instructions: "" };

async function readResponse(response: Response): Promise<ProjectResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`The Projects service returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as ProjectResponse;
  } catch {
    throw new Error("The Projects service returned invalid JSON.");
  }
}

export function WorkspaceProjects() {
  const router = useRouter();
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [fields, setFields] = useState<ProjectFields>(blankFields);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sessionResponse = await fetch("/api/account/session", { cache: "no-store" });
        const sessionData = await readResponse(sessionResponse) as ProjectResponse & { authenticated?: boolean };
        if (!active) return;
        if (!sessionResponse.ok) throw new Error(sessionData.error || "Account status could not be loaded.");
        if (!sessionData.authenticated) {
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        const response = await fetch("/api/projects", { cache: "no-store" });
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error || "Your projects could not be loaded.");
        if (active) setProjects(data.projects ?? []);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Your projects could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loading) return;
    const requestedId = new URLSearchParams(window.location.search).get("edit");
    if (!requestedId) return;
    const project = projects.find((entry) => entry.id === requestedId);
    if (project) {
      setEditingId(project.id);
      setFields({ name: project.name, description: project.description, instructions: project.instructions });
      setError("");
      setNotice("");
      setFormOpen(true);
    } else {
      setError("The requested project could not be found in this account.");
    }
    router.replace("/app/projects", { scroll: false });
  }, [loading, projects, router]);

  const visibleProjects = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return projects;
    return projects.filter((project) =>
      project.name.toLocaleLowerCase().includes(term) ||
      project.description.toLocaleLowerCase().includes(term) ||
      project.instructions.toLocaleLowerCase().includes(term),
    );
  }, [projects, search]);

  function openCreateForm() {
    setEditingId("");
    setFields(blankFields);
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEditForm(project: WorkspaceProject) {
    setEditingId(project.id);
    setFields({ name: project.name, description: project.description, instructions: project.instructions });
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/projects", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId ? { id: editingId, ...fields } : fields),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.project) throw new Error(data.error || "The project could not be saved.");
      setProjects((current) => [
        data.project!,
        ...current.filter((project) => project.id !== data.project!.id),
      ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
      setFormOpen(false);
      setEditingId("");
      setFields(blankFields);
      setNotice(editingId ? "Project changes saved." : "Project created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The project could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function removeProject(project: WorkspaceProject) {
    if (!window.confirm(`Permanently delete "${project.name}"? This cannot be undone.`)) return;
    setDeletingId(project.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/projects", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: project.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The project could not be deleted.");
      setProjects((current) => current.filter((entry) => entry.id !== project.id));
      setNotice("Project deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The project could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><FolderKanban size={19} /></span>
          <div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">Projects</h1></div>
        </div>
        {authenticated && <button type="button" onClick={openCreateForm} className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200"><Plus size={15} />New project</button>}
      </header>

      {!authenticated && !loading && <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center">
        <span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><FolderKanban size={20} /></span>
        <h2 className="mt-4 text-sm font-semibold text-white">Sign in to create private projects</h2>
        <p className="mt-2 max-w-md text-xs leading-5 text-white/45">Projects are saved to your Google account and are only available to you.</p>
        <button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/projects" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button>
      </section>}

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

      {formOpen && <section role="dialog" aria-modal="true" aria-labelledby="project-form-title" className="glass rounded-2xl border border-violet-200/15 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 id="project-form-title" className="text-sm font-semibold text-white">{editingId ? "Edit project" : "Create a project"}</h2><button type="button" onClick={() => setFormOpen(false)} disabled={saving} aria-label="Close project form" className="grid size-8 place-items-center rounded-lg text-white/45 hover:bg-white/[.06] disabled:opacity-40"><X size={15} /></button></div>
        <form onSubmit={(event) => void saveProject(event)} className="grid gap-4">
          <label className="grid gap-1.5 text-[11px] text-white/60">Project name<input autoFocus required maxLength={80} value={fields.name} onChange={(event) => setFields((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Product launch" className="h-10 rounded-xl border border-white/10 bg-black/20 px-3 text-xs text-white outline-none placeholder:text-white/25 focus:border-violet-200/35" /></label>
          <label className="grid gap-1.5 text-[11px] text-white/60">Description <span className="text-white/30">Optional</span><textarea maxLength={2000} rows={3} value={fields.description} onChange={(event) => setFields((current) => ({ ...current, description: event.target.value }))} placeholder="What are you working on?" className="resize-y rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs leading-5 text-white outline-none placeholder:text-white/25 focus:border-violet-200/35" /></label>
          <label className="grid gap-1.5 text-[11px] text-white/60">Project instructions <span className="text-white/30">Optional</span><textarea maxLength={4000} rows={3} value={fields.instructions} onChange={(event) => setFields((current) => ({ ...current, instructions: event.target.value }))} placeholder="Add context or guidance for work in this project." className="resize-y rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs leading-5 text-white outline-none placeholder:text-white/25 focus:border-violet-200/35" /></label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setFormOpen(false)} disabled={saving} className="h-9 rounded-xl border border-white/10 px-3 text-xs text-white/60 hover:bg-white/[.05] disabled:opacity-40">Cancel</button><button type="submit" disabled={saving || !fields.name.trim()} className="inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-50">{saving && <LoaderCircle size={13} className="animate-spin" />}{editingId ? "Save changes" : "Create project"}</button></div>
        </form>
      </section>}

      {authenticated && <label className="relative block max-w-lg"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects" aria-label="Search projects" className="h-10 w-full rounded-xl border border-white/[.08] bg-white/[.025] pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-violet-200/25" /></label>}

      {loading ? <div className="glass flex min-h-40 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading projects...</div> : authenticated && (visibleProjects.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleProjects.map((project) => <article key={project.id} className="glass flex min-h-48 flex-col rounded-2xl border border-white/[.07] p-4 transition hover:border-violet-200/15">
          <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-white"><Link href={`/app/projects/${encodeURIComponent(project.id)}`} className="transition hover:text-orange-100">{project.name}</Link></h2><span className="shrink-0 rounded-full border border-sky-200/10 bg-sky-200/[.04] px-2 py-1 text-[9px] text-sky-100/65">Private</span></div>
          <p className="mt-2 line-clamp-3 min-h-9 whitespace-pre-wrap text-[11px] leading-[18px] text-white/45">{project.description || "No description yet."}</p>
          {project.instructions && <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-white/35"><span className="text-white/50">Instructions:</span> {project.instructions}</p>}
          <p className="mt-auto pt-4 text-[9px] text-white/30">Updated {new Date(project.updatedAt).toLocaleDateString()}</p>
          <div className="mt-3 flex items-center gap-1.5 border-t border-white/[.06] pt-3">
            <Link href={`/app/projects/${encodeURIComponent(project.id)}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/65 hover:bg-white/[.05]">Open project</Link>
            <button type="button" onClick={() => openEditForm(project)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[10px] text-white/65 hover:bg-white/[.05]"><Pencil size={12} />Edit</button>
            <button type="button" onClick={() => void removeProject(project)} disabled={deletingId === project.id} aria-label={`Delete ${project.name}`} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[10px] text-rose-100/65 hover:bg-rose-100/[.06] disabled:opacity-40">{deletingId === project.id ? <LoaderCircle size={12} className="animate-spin" /> : <Trash2 size={12} />}Delete</button>
          </div>
        </article>)}
      </div> : authenticated && <div className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center">
        <span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><FolderKanban size={20} /></span>
        <h2 className="mt-4 text-sm font-semibold text-white">{search.trim() ? "No projects match your search" : "Your project space is ready"}</h2>
        <p className="mt-2 max-w-md text-xs leading-5 text-white/45">{search.trim() ? "Try another name, description, or instruction." : "Create a project to keep its description and working instructions together."}</p>
        {!search.trim() && <button type="button" onClick={openCreateForm} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={14} />Create your first project</button>}
      </div>)}
    </div>
  );
}
