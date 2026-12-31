"use client";

import { useEffect, useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { AlertTriangle, BookOpenCheck, ExternalLink, LoaderCircle, Search, Trash2 } from "lucide-react";
import type { ResearchRun } from "@/lib/research-store";

type ResearchResponse = { report?: ResearchRun; runs?: ResearchRun[]; error?: string; saved?: boolean };
type ConfigResponse = { researchConfigured?: boolean };

async function readJson(response: Response): Promise<ResearchResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`Deep Research returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as ResearchResponse;
  } catch {
    throw new Error("Deep Research returned invalid JSON.");
  }
}

export function DeepResearch() {
  const [question, setQuestion] = useState("");
  const [configured, setConfigured] = useState(false);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyAvailable, setHistoryAvailable] = useState(true);
  const [history, setHistory] = useState<ResearchRun[]>([]);
  const [report, setReport] = useState<ResearchRun | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [configResponse, historyResponse] = await Promise.all([
          fetch("/api/config", { cache: "no-store" }),
          fetch("/api/research", { cache: "no-store" }),
        ]);
        if (!configResponse.ok) throw new Error("Service configuration could not be loaded.");
        const config = await configResponse.json() as ConfigResponse;
        if (active) {
          setConfigured(config.researchConfigured === true);
          setConfigLoaded(true);
        }
        const data = await readJson(historyResponse);
        if (historyResponse.status === 401) {
          if (active) setHistoryAvailable(false);
          return;
        }
        if (!historyResponse.ok) throw new Error(data.error || "Saved research could not be loaded.");
        if (active) setHistory(data.runs ?? []);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Deep Research could not be loaded.");
      } finally {
        if (active) setLoadingHistory(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function runResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await readJson(response);
      if (!response.ok || !data.report) throw new Error(data.error || "Research could not be completed.");
      setReport(data.report);
      setNotice(data.saved ? "Report saved to your account." : "This guest report is temporary and will not be saved to history.");
      if (data.saved) setHistory((current) => [data.report!, ...current.filter((item) => item.id !== data.report!.id)].slice(0, 50));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Research could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSavedRun(run: ResearchRun) {
    if (!window.confirm("Delete this saved research report?")) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/research", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id }),
      });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "The report could not be deleted.");
      setHistory((current) => current.filter((entry) => entry.id !== run.id));
      if (report?.id === run.id) setReport(null);
      setNotice("Saved research report deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The report could not be deleted.");
    }
  }

  return <div className="mx-auto grid w-full max-w-[1400px] gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
    <main className="min-w-0 space-y-5">
      <header><p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.19em] text-violet-100/65"><BookOpenCheck size={13} />EVIDENCE-AWARE WORKSPACE</p><h1 className="mt-2 text-2xl font-medium tracking-tight sm:text-[28px]">Deep Research</h1><p className="mt-2 max-w-2xl text-xs leading-5 text-white/45">Search the web, then synthesize a report from returned sources. Source links come from the configured search provider; unsupported claims are not shown as cited findings.</p></header>

      {configLoaded && !configured && <div role="status" className="rounded-xl border border-amber-200/15 bg-amber-100/[.04] px-4 py-3 text-xs leading-5 text-amber-50/75"><strong className="font-medium">Research provider configuration required.</strong> Set server-only <code>TAVILY_API_KEY</code> and <code>GEMINI_API_KEY</code>, then restart the app. No simulated search is available.</div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white">×</button></div>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

      <form onSubmit={(event) => void runResearch(event)} className="glass rounded-2xl border border-white/[.08] p-4 sm:p-5">
        <label htmlFor="research-question" className="text-[11px] font-medium text-white/70">Research question</label>
        <textarea id="research-question" required minLength={5} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} rows={4} placeholder="What would you like to investigate?" className="mt-2 w-full resize-y rounded-xl border border-white/[.08] bg-black/15 px-3 py-3 text-xs leading-5 text-white outline-none placeholder:text-white/30 focus:border-violet-200/25" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-[9px] leading-4 text-white/35">Your question is sent to Tavily for web search. Returned excerpts are sent to Gemini for synthesis. Do not include sensitive information.</p><button type="submit" disabled={busy || !configured || question.trim().length < 5} className="inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-45">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Search size={14} />}{busy ? "Researching..." : configured ? "Search and synthesize" : "Configure provider"}</button></div>
      </form>

      {busy && <div role="status" aria-live="polite" className="glass flex items-center gap-3 rounded-xl border border-white/[.07] p-4"><LoaderCircle size={16} className="animate-spin text-violet-200" /><p className="text-xs text-white/55">Searching for sources and preparing a cited synthesis…</p></div>}

      {report && <article className="glass space-y-5 rounded-2xl border border-white/[.07] p-4 sm:p-6">
        <header><p className="text-[9px] font-medium uppercase tracking-[.16em] text-violet-200/60">Research report · {new Date(report.createdAt).toLocaleString()}</p><h2 className="mt-2 text-sm font-medium leading-6 text-white/85">{report.question}</h2></header>
        <section><h3 className="text-[10px] font-semibold uppercase tracking-[.13em] text-white/40">Summary</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-white/75">{report.summary}</p></section>
        <section><h3 className="text-[10px] font-semibold uppercase tracking-[.13em] text-white/40">Sourced findings</h3>{report.findings.length ? <ul className="mt-2 space-y-3">{report.findings.map((finding, index) => <li key={`${report.id}-finding-${index}`} className="rounded-xl border border-white/[.06] bg-white/[.015] p-3"><p className="text-xs leading-5 text-white/75">{finding.claim}</p><div className="mt-2 flex flex-wrap gap-2">{finding.sourceIds.map((id) => {
          const source = report.sources.find((item) => item.id === id);
          return source ? <a key={id} href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-violet-200/10 px-2 py-1 text-[9px] text-violet-100/75 hover:bg-violet-200/[.05]">{id}<ExternalLink size={10} /></a> : null;
        })}</div></li>)}</ul> : <p className="mt-2 text-xs text-white/45">The synthesis returned no findings with verifiable source references.</p>}</section>
        {report.limitations.length > 0 && <section><h3 className="text-[10px] font-semibold uppercase tracking-[.13em] text-white/40">Limitations</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-[10px] leading-5 text-white/50">{report.limitations.map((limitation, index) => <li key={`${report.id}-limit-${index}`}>{limitation}</li>)}</ul></section>}
        <section><h3 className="text-[10px] font-semibold uppercase tracking-[.13em] text-white/40">Search sources ({report.sources.length})</h3><ol className="mt-2 space-y-2">{report.sources.map((source) => <li key={source.id} className="flex items-start gap-2 text-[10px] leading-4"><span className="shrink-0 rounded border border-violet-200/10 px-1 text-[8px] text-violet-100/65">{source.id}</span><div className="min-w-0"><a href={source.url} target="_blank" rel="noopener noreferrer" className="break-words text-white/65 underline decoration-white/15 underline-offset-2 hover:text-violet-100">{source.title}</a><p className="mt-0.5 line-clamp-3 text-white/35">{source.excerpt}</p>{source.publishedAt && <p className="mt-0.5 text-[9px] text-white/25">Published {source.publishedAt}</p>}</div></li>)}</ol></section>
      </article>}
    </main>

    <aside className="min-w-0 xl:pt-[2px]"><section className="glass rounded-2xl border border-white/[.07] p-4"><div className="flex items-center justify-between gap-2"><div><p className="text-[9px] font-medium uppercase tracking-[.17em] text-white/30">PERSONAL LIBRARY</p><h2 className="mt-1 text-xs font-medium text-white/80">Saved research</h2></div><span className="text-[9px] text-white/35">{history.length}</span></div>
      {!historyAvailable ? <div className="mt-4"><p className="text-[10px] leading-5 text-white/40">Sign in to save reports and access them later. Guest research stays in this temporary session.</p><button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/research" })} className="mt-3 rounded-lg border border-violet-200/15 px-2.5 py-2 text-[10px] text-violet-100/75 hover:bg-violet-200/[.05]">Sign in with Google</button></div>
        : loadingHistory ? <p className="mt-4 flex items-center gap-2 text-[10px] text-white/35"><LoaderCircle size={12} className="animate-spin" />Loading history...</p>
          : history.length ? <div className="mt-3 space-y-2">{history.map((run) => <article key={run.id} className={`rounded-xl border p-2.5 ${report?.id === run.id ? "border-violet-200/20 bg-violet-200/[.04]" : "border-white/[.06]"}`}><div className="flex items-start gap-2"><button type="button" onClick={() => { setReport(run); setNotice(""); }} className="min-w-0 flex-1 text-left"><span className="line-clamp-2 block text-[10px] leading-4 text-white/70">{run.question}</span><span className="mt-1 block text-[9px] text-white/30">{new Date(run.createdAt).toLocaleDateString()} · {run.sources.length} sources</span></button><button type="button" onClick={() => void deleteSavedRun(run)} aria-label={`Delete report: ${run.question}`} className="grid size-7 shrink-0 place-items-center rounded text-white/30 hover:bg-rose-100/[.06] hover:text-rose-100"><Trash2 size={12} /></button></div></article>)}</div>
            : <p className="mt-4 text-[10px] leading-5 text-white/40">Saved reports will appear here after a signed-in research run.</p>}
    </section>
      <p className="mt-3 rounded-xl border border-white/[.06] px-3 py-2 text-[9px] leading-4 text-white/30">Search results can be incomplete or change over time. Review source pages before relying on findings.</p>
    </aside>
  </div>;
}
