"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { AlertTriangle, BarChart3, Database, FileSpreadsheet, LoaderCircle, Search, Trash2, Upload, X } from "lucide-react";
import type { DataAnalysisRun } from "@/lib/data-analysis-store";
import type { LibraryFileMetadata } from "@/lib/library-file-store";

type ApiResponse = {
  analysis?: DataAnalysisRun;
  analyses?: DataAnalysisRun[];
  files?: LibraryFileMetadata[];
  error?: string;
};
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedCsvMime = new Set(["text/csv", "application/vnd.ms-excel", "application/octet-stream", ""]);

async function readResponse(response: Response): Promise<ApiResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`The Data Analyst service returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as ApiResponse;
  } catch {
    throw new Error("The Data Analyst service returned invalid JSON.");
  }
}

export function DataAnalyst() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [files, setFiles] = useState<LibraryFileMetadata[]>([]);
  const [analyses, setAnalyses] = useState<DataAnalysisRun[]>([]);
  const [selectedFileId, setSelectedFileId] = useState("");
  const [selectedColumn, setSelectedColumn] = useState("");
  const [activeAnalysis, setActiveAnalysis] = useState<DataAnalysisRun | null>(null);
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
        const [fileResponse, analysisResponse] = await Promise.all([
          fetch("/api/library", { cache: "no-store" }),
          fetch("/api/data-analysis", { cache: "no-store" }),
        ]);
        const [fileData, analysisData] = await Promise.all([readResponse(fileResponse), readResponse(analysisResponse)]);
        if (!fileResponse.ok) throw new Error(fileData.error || "Your File Library could not be loaded.");
        if (!analysisResponse.ok) throw new Error(analysisData.error || "Saved analyses could not be loaded.");
        if (!active) return;
        const ownedFiles = fileData.files ?? [];
        const savedAnalyses = analysisData.analyses ?? [];
        setFiles(ownedFiles);
        setAnalyses(savedAnalyses);
        const csvFiles = ownedFiles.filter((file) => file.mimeType === "text/csv" && file.name.toLowerCase().endsWith(".csv"));
        setSelectedFileId(csvFiles.find((file) => file.size <= MAX_FILE_SIZE)?.id ?? "");
        setActiveAnalysis(savedAnalyses[0] ?? null);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "The Data Analyst could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const csvFiles = useMemo(() => files.filter((file) => file.mimeType === "text/csv" && file.name.toLowerCase().endsWith(".csv")), [files]);
  const columns = activeAnalysis?.result.columns ?? [];
  const chartColumn = columns.find((column) => column.name === selectedColumn) ??
    columns.find((column) => column.type === "number" && column.chartPoints.length) ??
    columns.find((column) => column.chartPoints.length);
  const chartScale = chartColumn ? Math.max(...chartColumn.chartPoints.map((point) => Math.abs(point.value)), 0) || 1 : 1;

  async function analyzeFile(fileId: string) {
    setAnalyzing(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/data-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.analysis) throw new Error(data.error || "The CSV could not be analyzed.");
      setActiveAnalysis(data.analysis);
      setSelectedColumn("");
      setAnalyses((current) => [data.analysis!, ...current.filter((item) => item.id !== data.analysis!.id)].slice(0, 100));
      setNotice(`Analysis of ${data.analysis.fileName} saved.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The CSV could not be analyzed.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function uploadCsv(file: File) {
    const extensionIsCsv = file.name.toLowerCase().endsWith(".csv");
    if (!extensionIsCsv || !allowedCsvMime.has(file.type)) {
      setError("Choose a CSV file with a .csv extension.");
      return;
    }
    if (!file.size) {
      setError("The selected CSV is empty.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("CSV files must be 5 MB or smaller for analysis.");
      return;
    }
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("files", file);
      const response = await fetch("/api/library", { method: "POST", body: formData });
      const data = await readResponse(response);
      if (!response.ok || !data.files?.[0]) throw new Error(data.error || "The CSV could not be uploaded.");
      const savedFile = data.files[0];
      setFiles((current) => [savedFile, ...current.filter((entry) => entry.id !== savedFile.id)]);
      setSelectedFileId(savedFile.id);
      setNotice(`${savedFile.name} uploaded to your private File Library.`);
      await analyzeFile(savedFile.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The CSV could not be uploaded.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function deleteAnalysis(run: DataAnalysisRun) {
    if (!window.confirm(`Delete the saved analysis for "${run.fileName}"? The CSV file in your File Library will not be deleted.`)) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/data-analysis", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The saved analysis could not be deleted.");
      const remaining = analyses.filter((entry) => entry.id !== run.id);
      setAnalyses(remaining);
      if (activeAnalysis?.id === run.id) setActiveAnalysis(remaining[0] ?? null);
      setNotice("Saved analysis deleted. Your CSV remains in the File Library.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The saved analysis could not be deleted.");
    }
  }

  return <div className="mx-auto w-full max-w-[1450px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><BarChart3 size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">Data Analyst</h1></div></div><div className="flex flex-wrap items-center gap-2">{authenticated && csvFiles.length > 0 && <label className="flex h-9 items-center gap-2 rounded-xl border border-white/[.08] px-2.5 text-[10px] text-white/45"><FileSpreadsheet size={13} /><span className="sr-only">Select a CSV file</span><select value={selectedFileId} onChange={(event) => setSelectedFileId(event.target.value)} className="max-w-48 bg-transparent text-[10px] text-white/65 outline-none"><option value="" className="bg-[#17121f]">Select a CSV</option>{csvFiles.map((file) => <option key={file.id} value={file.id} disabled={file.size > MAX_FILE_SIZE} className="bg-[#17121f]">{file.name}{file.size > MAX_FILE_SIZE ? " · over 5 MB" : ""}</option>)}</select></label>}<input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadCsv(file); }} />{authenticated && <><button type="button" onClick={() => fileInput.current?.click()} disabled={uploading || analyzing} className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/[.08] px-3 text-[10px] text-white/65 hover:bg-white/[.04] disabled:opacity-45"><Upload size={13} />{uploading ? "Uploading..." : "Upload CSV"}</button><button type="button" onClick={() => void analyzeFile(selectedFileId)} disabled={!selectedFileId || analyzing || uploading} className="inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-45">{analyzing ? <LoaderCircle size={13} className="animate-spin" /> : <Search size={13} />}{analyzing ? "Analyzing..." : "Analyze CSV"}</button></>}</div></header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white"><X size={14} /></button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

    {!authenticated && !loading && <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><Database size={20} /></span><h2 className="mt-4 text-sm font-semibold text-white">Sign in to analyze and save CSV reports</h2><p className="mt-2 max-w-md text-xs leading-5 text-white/45">CSV files are stored in your private File Library. Only your account can access its files and analysis history.</p><button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/data-analyst" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button></section>}

    {loading ? <div className="glass flex min-h-64 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading your data workspace...</div> : authenticated && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_290px]">
      <main className="min-w-0 space-y-4">
        {!activeAnalysis ? <section className="glass flex min-h-72 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><FileSpreadsheet size={20} /></span><h2 className="mt-4 text-sm font-semibold text-white">{csvFiles.length ? "Choose a CSV to analyze" : "Upload a CSV to get started"}</h2><p className="mt-2 max-w-lg text-xs leading-5 text-white/45">CSV data is processed on the server from your private File Library. Reports include column summaries, a data table, and charts derived from your file. Files up to 5 MB are supported.</p>{csvFiles.length ? <button type="button" disabled={!selectedFileId || analyzing} onClick={() => void analyzeFile(selectedFileId)} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200 disabled:opacity-45"><Search size={13} />Analyze selected CSV</button> : <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200 disabled:opacity-45"><Upload size={13} />Choose CSV</button>}</section>
          : <><section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-lg border border-emerald-200/10 bg-emerald-200/[.04] text-emerald-100/70"><FileSpreadsheet size={15} /></span><div className="min-w-0"><h2 className="truncate text-sm font-medium text-white/85">{activeAnalysis.fileName}</h2><p className="mt-1 text-[9px] text-white/35">Analyzed {new Date(activeAnalysis.createdAt).toLocaleString()} · {activeAnalysis.result.rowCount.toLocaleString()} records</p></div></div><span className="rounded-lg border border-white/[.07] px-2 py-1 text-[9px] text-white/40">{activeAnalysis.result.headers.length} columns</span></div><div className="mt-4 grid gap-2 sm:grid-cols-3">{activeAnalysis.result.insights.map((insight) => <p key={insight} className="rounded-xl border border-white/[.06] bg-white/[.015] px-3 py-2.5 text-[10px] leading-4 text-white/60">{insight}</p>)}</div></section>

            <section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">DISTRIBUTION</p><h2 className="mt-1 text-xs font-medium text-white/80">Column chart</h2></div><label className="flex items-center gap-2 text-[9px] text-white/40"><span>Column</span><select value={chartColumn?.name ?? ""} onChange={(event) => setSelectedColumn(event.target.value)} className="max-w-48 rounded-lg border border-white/[.08] bg-transparent px-2 py-1.5 text-[9px] text-white/65 outline-none"><option value="" className="bg-[#17121f]">Select column</option>{columns.filter((column) => column.chartPoints.length).map((column) => <option key={column.name} value={column.name} className="bg-[#17121f]">{column.name}{column.type === "text" ? " · categories" : ""}</option>)}</select></label></div>{chartColumn?.chartPoints.length ? <div role="img" aria-label={`${chartColumn.name} distribution chart`} className="max-h-80 space-y-2 overflow-y-auto pr-1">{chartColumn.chartPoints.map((point) => { const width = (Math.abs(point.value) / chartScale) * 100; return <div key={point.label} className="grid grid-cols-[minmax(65px,120px)_minmax(0,1fr)_70px] items-center gap-2"><span className="truncate text-[9px] text-white/45" title={point.label}>{point.label}</span><div className="h-2.5 overflow-hidden rounded-full bg-white/[.04]"><div className="h-full rounded-full bg-gradient-to-r from-violet-300/80 to-sky-200/70" style={{ width: `${Math.max(width, 2)}%` }} /></div><span className="text-right text-[9px] tabular-nums text-white/55">{point.value.toLocaleString(undefined, { maximumFractionDigits: 3 })}</span></div>; })}<p className="pt-1 text-[9px] text-white/25">{chartColumn.type === "number" ? "Numeric values from the first 30 records; bar width shows magnitude." : "Most frequent categories across all records."}</p></div> : <p className="py-8 text-center text-[10px] text-white/35">No chartable values in this column.</p>}</section>

            <section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-5"><div className="mb-3"><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">COLUMN PROFILE</p><h2 className="mt-1 text-xs font-medium text-white/80">Summary statistics</h2></div><div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">{columns.map((column) => <article key={column.name} className="rounded-xl border border-white/[.06] p-3"><div className="flex items-start justify-between gap-2"><h3 className="truncate text-[10px] font-medium text-white/75" title={column.name}>{column.name}</h3><span className="rounded border border-white/[.07] px-1.5 py-0.5 text-[8px] uppercase text-white/30">{column.type}</span></div><p className="mt-2 text-[9px] leading-4 text-white/40">{column.nonEmpty.toLocaleString()} values · {column.missing.toLocaleString()} missing · {column.unique.toLocaleString()} unique</p>{column.type === "number" && <p className="mt-1 text-[9px] tabular-nums text-violet-100/65">Min {column.minimum} · Avg {column.average} · Max {column.maximum}</p>}</article>)}</div></section>

            <section className="glass min-w-0 rounded-2xl border border-white/[.07] p-4 sm:p-5"><div className="mb-3"><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">DATA TABLE</p><h2 className="mt-1 text-xs font-medium text-white/80">Preview · first {activeAnalysis.result.preview.length} records</h2></div><div className="max-h-[440px] overflow-auto rounded-xl border border-white/[.06]"><table className="w-full border-collapse text-left text-[9px]"><thead className="sticky top-0 bg-[#17121f]"><tr><th className="whitespace-nowrap border-b border-white/[.07] px-3 py-2 font-medium text-white/40">#</th>{activeAnalysis.result.headers.map((header) => <th key={header} className="max-w-56 whitespace-nowrap border-b border-white/[.07] px-3 py-2 font-medium text-white/55" title={header}>{header}</th>)}</tr></thead><tbody>{activeAnalysis.result.preview.map((row) => <tr key={row.rowNumber} className="border-b border-white/[.04] last:border-0">{<td className="px-3 py-2 text-white/25">{row.rowNumber}</td>}{row.cells.map((cell, index) => <td key={`${row.rowNumber}-${index}`} className="max-w-56 truncate px-3 py-2 text-white/60" title={cell}>{cell || <span className="text-white/20">—</span>}</td>)}</tr>)}</tbody></table></div><p className="mt-2 text-[9px] text-white/25">Table preview is limited to 50 rows; long cell text is truncated to 200 characters.</p></section>
          </>}
      </main>

      <aside className="glass h-fit rounded-2xl border border-white/[.07] p-4"><div className="flex items-center justify-between gap-2"><div><p className="text-[9px] font-medium uppercase tracking-[.16em] text-white/30">PERSONAL HISTORY</p><h2 className="mt-1 text-xs font-medium text-white/80">Saved analyses</h2></div><span className="text-[9px] text-white/35">{analyses.length}</span></div>{analyses.length ? <div className="mt-3 space-y-2">{analyses.map((run) => <article key={run.id} className={`rounded-xl border p-2.5 ${activeAnalysis?.id === run.id ? "border-violet-200/20 bg-violet-200/[.04]" : "border-white/[.06]"}`}><div className="flex items-start gap-2"><button type="button" onClick={() => { setActiveAnalysis(run); setSelectedColumn(""); setError(""); setNotice(""); }} className="min-w-0 flex-1 text-left"><span className="block truncate text-[10px] text-white/70">{run.fileName}</span><span className="mt-1 block text-[9px] text-white/30">{run.result.rowCount.toLocaleString()} rows · {new Date(run.createdAt).toLocaleDateString()}</span></button><button type="button" onClick={() => void deleteAnalysis(run)} aria-label={`Delete analysis of ${run.fileName}`} className="grid size-7 shrink-0 place-items-center rounded text-white/30 hover:bg-rose-100/[.06] hover:text-rose-100"><Trash2 size={12} /></button></div></article>)}</div> : <p className="mt-4 text-[10px] leading-5 text-white/40">Analyzed reports will be saved here. Deleting a report does not remove its CSV from your File Library.</p>}
        <p className="mt-4 border-t border-white/[.06] pt-3 text-[9px] leading-4 text-white/30">Only CSV files in your File Library can be analyzed. Reports and CSV ownership are scoped to your account.</p>
      </aside>
    </div>}
  </div>;
}
