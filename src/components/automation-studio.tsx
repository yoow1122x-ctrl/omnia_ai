"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { Activity, AlertTriangle, ArrowRight, Bot, FileText, LoaderCircle, Play, Plus, Save, Search, Trash2, X } from "lucide-react";
import type { AutomationRun, AutomationWorkflow, AutomationWorkflowInput } from "@/lib/automation-store";

type WorkflowDraft = AutomationWorkflowInput & { id: string; updatedAt?: string };
type ApiResponse = {
  workflow?: AutomationWorkflow;
  workflows?: AutomationWorkflow[];
  run?: AutomationRun;
  runs?: AutomationRun[];
  error?: string;
};
const emptyWorkflow: WorkflowDraft = {
  id: "",
  title: "",
  instructions: "",
  outputTitle: "",
  outputFolder: "",
};

async function readResponse(response: Response): Promise<ApiResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`Automation Studio returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as ApiResponse;
  } catch {
    throw new Error("Automation Studio returned invalid JSON.");
  }
}

export function AutomationStudio() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runBusy, setRunBusy] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [search, setSearch] = useState("");
  const [workflows, setWorkflows] = useState<AutomationWorkflow[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [workflow, setWorkflow] = useState<WorkflowDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const sessionResponse = await fetch("/api/account/session", { cache: "no-store" });
        if (!sessionResponse.ok) throw new Error("Account status could not be loaded.");
        const session = await sessionResponse.json() as { authenticated?: boolean };
        if (!active) return;
        if (!session.authenticated) {
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        const [workflowResponse, runResponse] = await Promise.all([
          fetch("/api/automation", { cache: "no-store" }),
          fetch("/api/automation/runs", { cache: "no-store" }),
        ]);
        const [workflowData, runData] = await Promise.all([readResponse(workflowResponse), readResponse(runResponse)]);
        if (!workflowResponse.ok) throw new Error(workflowData.error || "Workflows could not be loaded.");
        if (!runResponse.ok) throw new Error(runData.error || "Execution history could not be loaded.");
        if (!active) return;
        const savedWorkflows = workflowData.workflows ?? [];
        setWorkflows(savedWorkflows);
        setRuns(runData.runs ?? []);
        if (savedWorkflows[0]) setWorkflow(savedWorkflows[0]);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Automation Studio could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const visibleWorkflows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return workflows.filter((item) => !term || item.title.toLocaleLowerCase().includes(term) || item.instructions.toLocaleLowerCase().includes(term));
  }, [workflows, search]);
  const workflowRuns = workflow?.id ? runs.filter((run) => run.workflowId === workflow.id) : [];
  const validWorkflow = Boolean(workflow?.title.trim() && workflow.instructions.trim().length >= 5 && workflow.outputTitle.trim());

  function canLeaveWorkflow() {
    return !dirty || window.confirm("Discard your unsaved workflow changes?");
  }

  function createWorkflow() {
    if (!canLeaveWorkflow()) return;
    setWorkflow({ ...emptyWorkflow });
    setDirty(false);
    setError("");
    setNotice("");
  }

  function openWorkflow(next: AutomationWorkflow) {
    if (workflow?.id === next.id || !canLeaveWorkflow()) return;
    setWorkflow(next);
    setDirty(false);
    setError("");
    setNotice("");
  }

  function updateWorkflow(patch: Partial<AutomationWorkflowInput>) {
    setWorkflow((current) => current ? { ...current, ...patch } : current);
    setDirty(true);
    setNotice("");
  }

  async function saveWorkflow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workflow) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const creating = !workflow.id;
      const response = await fetch("/api/automation", {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating
          ? { title: workflow.title, instructions: workflow.instructions, outputTitle: workflow.outputTitle, outputFolder: workflow.outputFolder }
          : { id: workflow.id, title: workflow.title, instructions: workflow.instructions, outputTitle: workflow.outputTitle, outputFolder: workflow.outputFolder }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.workflow) throw new Error(data.error || "The workflow could not be saved.");
      setWorkflow(data.workflow);
      setWorkflows((current) => [data.workflow!, ...current.filter((item) => item.id !== data.workflow!.id)]
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
      setDirty(false);
      setNotice(creating ? "Workflow created and saved." : "Workflow configuration saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The workflow could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function refreshRuns() {
    const response = await fetch("/api/automation/runs", { cache: "no-store" });
    const data = await readResponse(response);
    if (!response.ok) throw new Error(data.error || "Execution history could not be refreshed.");
    setRuns(data.runs ?? []);
  }

  async function runWorkflow() {
    if (!workflow?.id || dirty) return;
    setRunBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/automation/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId: workflow.id }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.run) throw new Error(data.error || "The workflow did not complete.");
      setRuns((current) => [data.run!, ...current.filter((run) => run.id !== data.run!.id)].slice(0, 100));
      setNotice(`Completed. “${data.run.outputTitle}” was saved to Documents.`);
    } catch (reason) {
      let message = reason instanceof Error ? reason.message : "The workflow did not complete.";
      try {
        await refreshRuns();
      } catch (historyError) {
        message += ` Execution history refresh also failed: ${historyError instanceof Error ? historyError.message : "unknown error"}`;
      }
      setError(message);
    } finally {
      setRunBusy(false);
    }
  }

  async function deleteWorkflow(target: AutomationWorkflow) {
    if (!window.confirm(`Permanently delete "${target.title}" and its execution history? Saved documents will remain.`)) return;
    setDeletingId(target.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/automation", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The workflow could not be deleted.");
      const remaining = workflows.filter((item) => item.id !== target.id);
      setWorkflows(remaining);
      setRuns((current) => current.filter((run) => run.workflowId !== target.id));
      if (workflow?.id === target.id) {
        setWorkflow(remaining[0] ?? null);
        setDirty(false);
      }
      setNotice("Workflow and execution history deleted. Generated documents were kept.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The workflow could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  async function deleteRun(run: AutomationRun) {
    if (!window.confirm("Delete this execution history entry? The saved document, if any, will remain.")) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/automation/runs", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The execution record could not be deleted.");
      setRuns((current) => current.filter((entry) => entry.id !== run.id));
      setNotice("Execution history entry deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The execution record could not be deleted.");
    }
  }

  return <div className="mx-auto w-full max-w-[1500px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><Activity size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">Automation Studio</h1></div></div>{authenticated && <button type="button" onClick={createWorkflow} className="inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={13} />New workflow</button>}</header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

    {!authenticated && !loading && <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><Bot size={20} /></span><h2 className="mt-4 text-sm font-semibold text-white">Sign in to configure private workflows</h2><p className="mt-2 max-w-md text-xs leading-5 text-white/45">Manual workflow runs use your configured Gemini service and save outputs to your Documents.</p><button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/automation" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button></section>}

    {loading ? <div className="glass flex min-h-64 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading workflows...</div> : authenticated && <div className="grid gap-4 2xl:grid-cols-[270px_minmax(0,1fr)_300px] xl:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="glass flex min-h-52 flex-col rounded-2xl border border-white/[.07] p-3"><label className="relative block"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search workflows" placeholder="Search workflows" className="h-9 w-full rounded-lg border border-white/[.07] bg-white/[.02] pl-8 pr-2 text-[10px] text-white outline-none placeholder:text-white/25" /></label><div className="mt-3 flex-1 space-y-1">{visibleWorkflows.map((item) => <div key={item.id} className={`group flex items-start gap-2 rounded-xl border p-2.5 ${workflow?.id === item.id ? "border-violet-200/15 bg-violet-200/[.04]" : "border-transparent hover:bg-white/[.02]"}`}><button type="button" onClick={() => openWorkflow(item)} className="min-w-0 flex-1 text-left"><span className="block truncate text-[10px] font-medium text-white/70">{item.title}</span><span className="mt-1 block truncate text-[9px] text-white/30">Save to {item.outputFolder || "Unfiled"} · Manual</span></button><button type="button" onClick={() => void deleteWorkflow(item)} disabled={deletingId === item.id} aria-label={`Delete ${item.title}`} className="grid size-7 shrink-0 place-items-center rounded text-white/25 hover:bg-rose-100/[.06] hover:text-rose-100 disabled:opacity-40"><Trash2 size={12} /></button></div>)}{!visibleWorkflows.length && <div className="px-3 py-8 text-center text-[10px] text-white/35">{search ? "No workflows match your search." : "Create a workflow to define a repeatable task."}</div>}</div><p className="mt-3 border-t border-white/[.06] pt-3 text-[9px] text-white/30">{workflows.length} saved workflow{workflows.length === 1 ? "" : "s"}</p></aside>

      <main className="min-w-0">
        {!workflow ? <section className="glass flex min-h-[480px] flex-col items-center justify-center rounded-2xl border border-white/[.07] p-5 text-center"><Activity size={23} className="text-violet-200/45" /><h2 className="mt-3 text-sm font-medium text-white/75">Build a manual workflow</h2><p className="mt-1 max-w-md text-[10px] leading-5 text-white/35">Configure a repeatable Gemini writing task. Each successful run saves its real output as a private Document.</p><button type="button" onClick={createWorkflow} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={13} />Create workflow</button></section>
          : <form onSubmit={(event) => void saveWorkflow(event)} className="glass space-y-4 rounded-2xl border border-white/[.07] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">WORKFLOW CONFIGURATION</p><h2 className="mt-1 text-xs font-medium text-white/80">{workflow.id ? "Edit workflow" : "New workflow"}</h2></div><span className="rounded-lg border border-sky-200/10 bg-sky-200/[.03] px-2 py-1 text-[9px] text-sky-100/55">Manual trigger</span></div>
            <label className="grid gap-1.5 text-[10px] text-white/50">Workflow name<input required maxLength={120} value={workflow.title} onChange={(event) => updateWorkflow({ title: event.target.value })} placeholder="e.g. Weekly project summary" className="h-10 rounded-xl border border-white/[.08] bg-black/15 px-3 text-xs text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /></label>
            <label className="grid gap-1.5 text-[10px] text-white/50">Instructions<textarea required minLength={5} maxLength={4000} rows={7} value={workflow.instructions} onChange={(event) => updateWorkflow({ instructions: event.target.value })} placeholder="Describe the exact content you want Gemini to create each time this workflow runs." className="resize-y rounded-xl border border-white/[.08] bg-black/15 px-3 py-3 text-xs leading-5 text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /><span className="text-right text-[9px] text-white/25">{workflow.instructions.length} / 4,000 characters</span></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-[10px] text-white/50">Output document title<input required maxLength={160} value={workflow.outputTitle} onChange={(event) => updateWorkflow({ outputTitle: event.target.value })} placeholder="Generated report" className="h-10 rounded-xl border border-white/[.08] bg-black/15 px-3 text-xs text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /></label><label className="grid gap-1.5 text-[10px] text-white/50">Documents folder <span className="text-white/25">Optional</span><input maxLength={80} value={workflow.outputFolder} onChange={(event) => updateWorkflow({ outputFolder: event.target.value })} placeholder="e.g. Weekly reports" className="h-10 rounded-xl border border-white/[.08] bg-black/15 px-3 text-xs text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /></label></div>
            <p className="rounded-xl border border-white/[.06] bg-white/[.015] px-3 py-2.5 text-[9px] leading-4 text-white/35">A run sends the saved instructions to Gemini. It does not access external services or run on a schedule. Generated text is saved to your Documents.</p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.06] pt-3"><span className={`text-[9px] ${dirty ? "text-amber-100/60" : "text-white/30"}`}>{dirty ? "Unsaved changes" : workflow.id ? `Updated ${new Date(workflow.updatedAt ?? "").toLocaleString()}` : "New unsaved workflow"}</span><div className="flex items-center gap-2"><button type="submit" disabled={saving || !dirty || !validWorkflow} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[.08] px-3 text-[10px] text-white/60 hover:bg-white/[.04] disabled:cursor-not-allowed disabled:opacity-40">{saving ? <LoaderCircle size={12} className="animate-spin" /> : <Save size={12} />}{saving ? "Saving" : "Save workflow"}</button><button type="button" onClick={() => void runWorkflow()} disabled={!workflow.id || dirty || !validWorkflow || runBusy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-40">{runBusy ? <LoaderCircle size={12} className="animate-spin" /> : <Play size={12} />}{runBusy ? "Running..." : "Run now"}</button></div></div>
          </form>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.06] px-3 py-2.5 text-[9px] leading-4 text-white/30"><span>Executions require the server-side <code>GEMINI_API_KEY</code>. Each run is recorded, including configuration/provider failures.</span><Link href="/app/documents" className="inline-flex shrink-0 items-center gap-1 text-violet-100/65 hover:text-violet-50">Documents <ArrowRight size={11} /></Link></div>
      </main>

      <aside className="glass h-fit rounded-2xl border border-white/[.07] p-4 2xl:col-auto xl:col-span-2 2xl:row-auto"><div className="flex items-center justify-between gap-2"><div><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">EXECUTION HISTORY</p><h2 className="mt-1 text-xs font-medium text-white/80">{workflow ? "Selected workflow" : "All workflows"}</h2></div><span className="text-[9px] text-white/35">{workflow ? workflowRuns.length : runs.length}</span></div>{(workflow ? workflowRuns : runs).length ? <div className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto">{(workflow ? workflowRuns : runs).map((run) => <article key={run.id} className="rounded-xl border border-white/[.06] p-2.5"><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><span className={`inline-flex rounded border px-1.5 py-0.5 text-[8px] uppercase ${run.status === "completed" ? "border-emerald-200/10 text-emerald-100/65" : run.status === "failed" ? "border-rose-200/10 text-rose-100/65" : "border-amber-200/10 text-amber-100/65"}`}>{run.status}</span><p className="mt-1.5 truncate text-[10px] text-white/65">{run.workflowTitle}</p><p className="mt-1 text-[9px] text-white/30">{new Date(run.startedAt).toLocaleString()}</p>{run.outputDocumentId && <Link href="/app/documents" className="mt-2 inline-flex items-center gap-1 text-[9px] text-violet-100/65 hover:text-violet-50"><FileText size={10} />{run.outputTitle || "Open saved document"}<ArrowRight size={10} /></Link>}{run.error && <p className="mt-2 text-[9px] leading-4 text-rose-100/65">{run.error}</p>}</div><button type="button" onClick={() => void deleteRun(run)} aria-label="Delete execution history" className="grid size-7 shrink-0 place-items-center rounded text-white/25 hover:bg-rose-100/[.06] hover:text-rose-100"><Trash2 size={12} /></button></div></article>)}</div> : <p className="mt-4 text-[10px] leading-5 text-white/40">Runs will be recorded here. Failed runs are shown with their readable cause.</p>}<p className="mt-4 border-t border-white/[.06] pt-3 text-[9px] leading-4 text-white/30">Workflow deletion removes its execution records. Generated Documents remain until you delete them separately.</p></aside>
    </div>}
  </div>;
}
