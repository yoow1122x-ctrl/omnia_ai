"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import JSZip from "jszip";
import {
  AlertTriangle, ArrowDownToLine, Check, Code2, Eye, FileCode2, FolderOpen,
  LoaderCircle, Monitor, Play, RefreshCw, Rocket, Save, Smartphone, Sparkles, Tablet, Undo2,
  WandSparkles, X,
} from "lucide-react";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createUuid } from "@/lib/uuid";
import { getTemporaryWebsite, saveTemporaryWebsite } from "@/lib/guest-website-store";
import {
  createFrameworkFiles, safeProjectName, sourceFiles, WEBSITE_TEMPLATES,
  type WebsiteFile, type WebsiteProject,
} from "@/lib/web-builder/project";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror").then((module) => module.default), { ssr: false });

type PreviewResult = { previewDocument: string; warnings: string[] };
type GeneratedRevision = {
  name: string;
  summary: string;
  files: WebsiteFile[];
  changedFiles: string[];
  removedFiles: string[];
};
type PreviewMode = "desktop" | "tablet" | "mobile";

async function readGenerationResponse(response: Response): Promise<GeneratedRevision> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
  const body = await response.text();
  if (contentType !== "application/json" && !contentType.endsWith("+json")) {
    const isHtml = contentType === "text/html" || /^\s*(?:<!doctype\s+html|<html\b)/i.test(body);
    if (isHtml) throw new Error(`Website generation returned an HTML page (HTTP ${response.status}). Rebuild and restart the Web Builder server.`);
    throw new Error(`Website generation returned an unexpected response (HTTP ${response.status}${contentType ? `, ${contentType}` : ""}).`);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error(`Website generation returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Website generation returned an invalid response object.");
  }
  const data = payload as Partial<GeneratedRevision> & { error?: string };
  if (!response.ok) throw new Error(data.error || `Website generation failed with HTTP ${response.status}.`);
  if (typeof data.name !== "string" || typeof data.summary !== "string" || !Array.isArray(data.files)
    || !Array.isArray(data.changedFiles) || !Array.isArray(data.removedFiles)) {
    throw new Error("Website generation returned an incomplete project response.");
  }
  return data as GeneratedRevision;
}

async function buildPreview(name: string, files: WebsiteFile[], signal?: AbortSignal): Promise<PreviewResult> {
  const response = await fetch("/api/web-builder/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, files }),
    cache: "no-store",
    signal,
  });
  const result = await response.json() as Partial<PreviewResult> & { error?: string };
  if (!response.ok || typeof result.previewDocument !== "string") {
    throw new Error(result.error || "Could not build the website preview.");
  }
  return { previewDocument: result.previewDocument, warnings: result.warnings ?? [] };
}

function fileLanguage(path: string) {
  if (path.endsWith(".css")) return css();
  if (path.endsWith(".html")) return html();
  return javascript({ jsx: true });
}

function getMissingEnvironmentReferences(files: WebsiteFile[]) {
  const names = new Set<string>();
  const expression = /\b(?:process\.env|import\.meta\.env)\.([A-Z][A-Z0-9_]*)/g;
  for (const file of sourceFiles(files)) {
    for (const match of file.content.matchAll(expression)) names.add(match[1]);
  }
  return [...names];
}

export function WebBuilder() {
  const router = useRouter();
  const [project, setProject] = useState<WebsiteProject | null>(null);
  const [projectName, setProjectName] = useState("");
  const [files, setFiles] = useState<WebsiteFile[]>([]);
  const [selectedFile, setSelectedFile] = useState("src/App.jsx");
  const [prompt, setPrompt] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [pendingRevision, setPendingRevision] = useState<GeneratedRevision | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<WebsiteProject | null>(null);
  const [summary, setSummary] = useState("");
  const [lastEditPrompt, setLastEditPrompt] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [busy, setBusy] = useState<"generate" | "save" | "download" | null>(null);
  const [error, setError] = useState("");
  const [previewDocument, setPreviewDocument] = useState("");
  const [candidateDocument, setCandidateDocument] = useState("");
  const [previewingCandidate, setPreviewingCandidate] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");
  const [buildState, setBuildState] = useState<"idle" | "building" | "ready" | "error">("idle");
  const [buildError, setBuildError] = useState("");
  const [runtimeError, setRuntimeError] = useState("");
  const [buildWarnings, setBuildWarnings] = useState<string[]>([]);
  const [previewKey, setPreviewKey] = useState(0);
  const buildRequestId = useRef(0);
  const buildAbortController = useRef<AbortController | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let active = true;
    const requestedId = new URLSearchParams(window.location.search).get("project");
    async function loadProject() {
      try {
        const accountResponse = await fetch("/api/account/session", { cache: "no-store" });
        const account = accountResponse.ok ? await accountResponse.json() as { authenticated?: boolean; account?: { id?: string } } : {};
        if (!active) return;
        const isAuthenticated = account.authenticated === true;
        const signedInAccountId = typeof account.account?.id === "string" ? account.account.id : null;
        setAuthenticated(isAuthenticated);
        setAccountId(signedInAccountId);
        if (requestedId) {
          if (isAuthenticated) {
            const response = await fetch(`/api/websites?id=${encodeURIComponent(requestedId)}`, { cache: "no-store" });
            if (response.ok) {
              const data = await response.json() as { project: WebsiteProject };
              if (active) setProject(data.project);
              if (active) {
                setProjectName(data.project.name);
                setFiles(data.project.files);
                setSummary(data.project.summary);
                setPrompt(data.project.prompt);
                setIsSaved(true);
                setPreviewDocument("");
              }
            } else {
              const temporary = isAuthenticated
                ? signedInAccountId ? getTemporaryWebsite(requestedId, signedInAccountId) : null
                : getTemporaryWebsite(requestedId);
              if (temporary && active) {
                setProject(temporary);
                setProjectName(temporary.name);
                setFiles(temporary.files);
                setSummary(temporary.summary);
                setPrompt(temporary.prompt);
              } else if (active) {
                const data = await response.json() as { error?: string };
                setError(data.error || "Website not found or you do not have access.");
              }
            }
          } else {
            const temporary = getTemporaryWebsite(requestedId);
            if (temporary && active) {
              setProject(temporary);
              setProjectName(temporary.name);
              setFiles(temporary.files);
              setSummary(temporary.summary);
              setPrompt(temporary.prompt);
            } else if (active) setError("This temporary website is no longer available in this browser session.");
          }
        }
      } catch {
        if (active) setError("Could not load your website workspace. Check your connection and try again.");
      } finally {
        if (active) setLoaded(true);
      }
    }
    void loadProject();
    return () => {
      active = false;
    };
  }, []);

  const compileCurrent = useCallback(async (currentFiles: WebsiteFile[], name: string) => {
    const requestId = ++buildRequestId.current;
    buildAbortController.current?.abort();
    const controller = new AbortController();
    buildAbortController.current = controller;
    setBuildState("building");
    setBuildError("");
    setRuntimeError("");
    try {
      const result = await buildPreview(name, currentFiles, controller.signal);
      if (requestId !== buildRequestId.current) return;
      setPreviewDocument(result.previewDocument);
      setBuildWarnings(result.warnings);
      setPreviewingCandidate(false);
      setBuildState("ready");
      setPreviewKey((key) => key + 1);
    } catch (cause) {
      if (controller.signal.aborted || requestId !== buildRequestId.current) return;
      setBuildState("error");
      setBuildError(cause instanceof Error ? cause.message : "Could not build the website preview.");
    }
  }, []);

  useEffect(() => {
    if (!loaded || !project || files.length === 0) return;
    const timeout = window.setTimeout(() => {
      void compileCurrent(files, projectName || project.name);
    }, 650);
    return () => window.clearTimeout(timeout);
  }, [compileCurrent, files, loaded, project, projectName]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== iframeRef.current?.contentWindow || !event.data || typeof event.data !== "object") return;
      const data = event.data as { type?: unknown; message?: unknown };
      if (data.type === "omnia-preview-error") {
        setRuntimeError(typeof data.message === "string" ? data.message.slice(0, 500) : "The website preview encountered a runtime error.");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => () => {
    buildAbortController.current?.abort();
  }, []);

  const currentFile = files.find((file) => file.path === selectedFile);
  const currentFileEditable = Boolean(currentFile && currentFile.path.startsWith("src/") && currentFile.path !== "src/main.jsx");
  const extensions = useMemo(() => [fileLanguage(selectedFile)], [selectedFile]);
  const missingEnvironment = useMemo(() => getMissingEnvironmentReferences(files), [files]);

  function updateProjectFiles(nextFiles: WebsiteFile[]) {
    setFiles(nextFiles);
    setPreviewingCandidate(false);
    setProject((current) => {
      if (!current) return current;
      const next = { ...current, name: safeProjectName(projectName || current.name), files: nextFiles };
      cacheTemporaryProject(next);
      return next;
    });
  }

  function cacheTemporaryProject(next: WebsiteProject) {
    if (!authenticated || accountId) saveTemporaryWebsite(next, authenticated ? accountId : null);
  }

  async function generateWebsite(requestPrompt: string, template?: string) {
    const text = requestPrompt.trim();
    if (text.length < 8) {
      setError("Describe the website you want in at least 8 characters.");
      return;
    }
    setBusy("generate");
    setError("");
    setPendingRevision(null);
    setCandidateDocument("");
    setPreviewingCandidate(false);
    try {
      const response = await fetch("/api/web-builder/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          template,
          ...(project ? { files: sourceFiles(files) } : {}),
        }),
      });
      const data = await readGenerationResponse(response);
      setLastEditPrompt(text);
      if (project) {
        setPendingRevision(data);
        setCandidateDocument("");
      } else {
        const now = new Date().toISOString();
        const nextProject: WebsiteProject = {
          id: createUuid(),
          name: data.name,
          prompt: text,
          summary: data.summary,
          files: data.files,
          createdAt: now,
          updatedAt: now,
        };
        setProject(nextProject);
        setProjectName(nextProject.name);
        setFiles(nextProject.files);
        setSelectedFile("src/App.jsx");
        setSummary(nextProject.summary);
        setUndoSnapshot(null);
        setIsSaved(false);
        cacheTemporaryProject(nextProject);
        router.replace(`/app/web-builder?project=${encodeURIComponent(nextProject.id)}`);
      }
      setPrompt("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Website generation failed.");
    } finally {
      setBusy(null);
    }
  }

  async function previewChanges() {
    if (!pendingRevision) return;
    setBuildError("");
    setBuildState("building");
    try {
      const result = await buildPreview(pendingRevision.name, pendingRevision.files);
      setCandidateDocument(result.previewDocument);
      setBuildWarnings(result.warnings);
      setPreviewingCandidate(true);
      setBuildState("ready");
      setPreviewKey((key) => key + 1);
    } catch (cause) {
      setBuildState("error");
      setBuildError(cause instanceof Error ? cause.message : "Could not build the proposed changes.");
    }
  }

  function applyChanges() {
    if (!project || !pendingRevision) return;
    setIsSaved(false);
    setUndoSnapshot(project);
    const next: WebsiteProject = {
      ...project,
      name: safeProjectName(pendingRevision.name),
      prompt: lastEditPrompt || project.prompt,
      summary: pendingRevision.summary,
      files: pendingRevision.files,
      updatedAt: new Date().toISOString(),
    };
    setProject(next);
    setProjectName(next.name);
    setFiles(next.files);
    setSummary(next.summary);
    cacheTemporaryProject(next);
    setPendingRevision(null);
    setCandidateDocument("");
    setPreviewingCandidate(false);
  }

  function undoChanges() {
    if (!undoSnapshot) return;
    setIsSaved(false);
    setProject(undoSnapshot);
    setProjectName(undoSnapshot.name);
    setFiles(undoSnapshot.files);
    setSummary(undoSnapshot.summary);
    cacheTemporaryProject(undoSnapshot);
    setUndoSnapshot(null);
    setPendingRevision(null);
    setPreviewingCandidate(false);
  }

  async function saveProject() {
    if (!project) return;
    setBusy("save");
    setError("");
    const next: WebsiteProject = {
      ...project,
      name: safeProjectName(projectName),
      files,
      summary,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (!authenticated) {
        cacheTemporaryProject(next);
        setProject(next);
        setIsSaved(true);
        return;
      }
      const response = await fetch("/api/websites", {
        method: isSaved ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await response.json() as { project?: WebsiteProject; error?: string };
      if (!response.ok || !data.project) throw new Error(data.error || "Could not save the project.");
      setProject(data.project);
      setProjectName(data.project.name);
      setIsSaved(true);
      cacheTemporaryProject(data.project);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the project.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadProject() {
    if (!project) return;
    setBusy("download");
    setError("");
    try {
      const zip = new JSZip();
      const appSource = files.find((file) => file.path === "src/App.jsx")?.content;
      const downloadFiles = createFrameworkFiles(projectName || project.name, appSource)
        .concat(sourceFiles(files));
      for (const file of downloadFiles) zip.file(file.path, file.content);
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${safeProjectName(projectName || project.name).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "omnia-website"}.zip`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the project download.");
    } finally {
      setBusy(null);
    }
  }

  async function refreshPreview() {
    if (!project) return;
    await compileCurrent(files, projectName || project.name);
  }

  const activeDocument = previewingCandidate && candidateDocument ? candidateDocument : previewDocument;
  const previewWidths: Record<PreviewMode, string> = { desktop: "100%", tablet: "768px", mobile: "390px" };

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><Code2 size={20} /></span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">OMNIA AI WORKSPACE</p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">Web Builder</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/app/websites" className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[.035] px-3 text-xs text-white/65 transition hover:bg-white/[.07]"><FolderOpen size={15} />My Websites</Link>
          {project && <>
            <button type="button" onClick={() => void downloadProject()} disabled={busy !== null} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[.035] px-3 text-xs text-white/65 transition hover:bg-white/[.07] disabled:opacity-50"><ArrowDownToLine size={15} />Download Project</button>
            <button type="button" onClick={() => void saveProject()} disabled={busy !== null} className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200 disabled:opacity-50">{busy === "save" ? <LoaderCircle size={15} className="animate-spin" /> : isSaved ? <Check size={15} /> : <Save size={15} />}{isSaved ? "Saved" : "Save Project"}</button>
          </>}
        </div>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white" onClick={() => setError("")}><X size={15} /></button></div>}

      {!project && <section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="website-prompt" className="text-sm font-medium text-white">What would you like to build?</label>
            <p className="mt-1 text-xs leading-5 text-white/45">Describe the pages, visual style, and interactions. Gemini will create editable React source files and a real isolated preview.</p>
          </div>
          <span className="hidden rounded-full border border-violet-300/15 bg-violet-300/[.06] px-2.5 py-1 text-[10px] text-violet-100/70 sm:inline-flex"><Sparkles size={12} className="mr-1.5" />Gemini powered</span>
        </div>
        <textarea id="website-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={4000} rows={4} placeholder="Create a modern dark e-commerce website with product cards, a working shopping cart, and responsive mobile design..." className="mt-4 w-full resize-y rounded-xl border border-white/[.09] bg-[#09070f]/75 px-4 py-3 text-sm leading-6 text-white outline-none placeholder:text-white/25 focus:border-violet-300/40" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[10px] text-white/30">{prompt.length}/4000 characters</span>
          <button type="button" onClick={() => void generateWebsite(prompt || WEBSITE_TEMPLATES.find((template) => template.id === selectedTemplate)?.prompt || "", selectedTemplate ?? undefined)} disabled={busy !== null} className="inline-flex h-10 items-center gap-2 rounded-xl bg-violet-300 px-4 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200 disabled:opacity-55">
            {busy === "generate" ? <><LoaderCircle size={15} className="animate-spin" />Generating project...</> : <><WandSparkles size={15} />Start Building</>}
          </button>
        </div>
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[11px] font-semibold uppercase tracking-[.16em] text-white/45">Start with a template</h2><span className="text-[10px] text-white/30">or begin with your own prompt</span></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{WEBSITE_TEMPLATES.map((template) => <button type="button" key={template.id} onClick={() => { setSelectedTemplate(template.id); setPrompt(template.prompt); }} className={`rounded-xl border p-3 text-left transition ${selectedTemplate === template.id ? "border-violet-300/35 bg-violet-300/[.08]" : "border-white/[.07] bg-white/[.02] hover:border-white/15 hover:bg-white/[.04]"}`}><span className="flex items-center gap-2 text-xs font-medium text-white/85"><span className="grid size-7 place-items-center rounded-lg bg-violet-200/[.08] text-violet-200"><Sparkles size={13} /></span>{template.name}</span><span className="mt-2 block text-[10px] leading-4 text-white/40">{template.detail}</span></button>)}</div>
        </div>
      </section>}

      {project && <>
        <section className="glass flex flex-wrap items-center gap-3 rounded-2xl border border-white/[.07] p-3 sm:p-4">
          <div className="min-w-0 flex-1">
            <label htmlFor="project-name" className="sr-only">Website project name</label>
            <input id="project-name" value={projectName} onChange={(event) => { setProjectName(event.target.value); setIsSaved(false); }} onBlur={() => {
              const name = safeProjectName(projectName);
              setProjectName(name);
              setProject((current) => {
                if (!current) return current;
                const next = { ...current, name };
                cacheTemporaryProject(next);
                return next;
              });
            }} maxLength={80} className="w-full bg-transparent text-sm font-semibold text-white outline-none placeholder:text-white/30" placeholder="Untitled Website" />
            <p className="mt-1 truncate text-[11px] text-white/45">{summary || "Your project source, preview, and AI edits live here."}</p>
          </div>
          {buildState === "building" && <span className="inline-flex items-center gap-1.5 text-[10px] text-violet-100/75"><LoaderCircle size={13} className="animate-spin" />Building preview</span>}
          {buildState === "ready" && <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-200/75"><Check size={13} />Preview ready</span>}
          {isSaved && <span className="rounded-full border border-emerald-300/15 bg-emerald-300/[.06] px-2.5 py-1 text-[10px] text-emerald-100/75">Saved to {authenticated ? "your account" : "this session"}</span>}
        </section>

        <section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-5">
          <div className="flex items-center gap-2"><WandSparkles size={16} className="text-violet-200" /><h2 className="text-sm font-medium text-white">{pendingRevision ? "Proposed changes" : "Continue building with AI"}</h2></div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={4000} rows={2} placeholder="Ask for a change, e.g. “Add a pricing page and make the mobile menu work”..." className="min-h-[68px] flex-1 resize-y rounded-xl border border-white/[.09] bg-[#09070f]/75 px-3.5 py-2.5 text-xs leading-5 text-white outline-none placeholder:text-white/25 focus:border-violet-300/40" />
            <button type="button" onClick={() => void generateWebsite(prompt)} disabled={busy !== null} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 self-end rounded-xl bg-violet-300 px-4 text-xs font-semibold text-[#130c1b] transition hover:bg-violet-200 disabled:opacity-55 sm:self-stretch">{busy === "generate" ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />}{busy === "generate" ? "Working..." : "Propose Changes"}</button>
          </div>
          {pendingRevision && <div className="mt-4 rounded-xl border border-violet-200/15 bg-violet-200/[.045] p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-semibold text-violet-50">{pendingRevision.name}</p><p className="mt-1 text-[11px] leading-5 text-white/55">{pendingRevision.summary}</p></div>
              <button type="button" onClick={() => { setPendingRevision(null); setCandidateDocument(""); setPreviewingCandidate(false); }} aria-label="Discard proposed changes" className="rounded-lg p-1.5 text-white/40 hover:bg-white/[.07] hover:text-white"><X size={14} /></button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {pendingRevision.changedFiles.map((path) => <span key={path} className="rounded-md border border-emerald-200/10 bg-emerald-200/[.04] px-2 py-1 font-mono text-[9px] text-emerald-100/70">+ {path}</span>)}
              {pendingRevision.removedFiles.map((path) => <span key={path} className="rounded-md border border-rose-200/10 bg-rose-200/[.04] px-2 py-1 font-mono text-[9px] text-rose-100/70">− {path}</span>)}
              {!pendingRevision.changedFiles.length && !pendingRevision.removedFiles.length && <span className="text-[10px] text-white/45">No source files changed.</span>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void previewChanges()} disabled={buildState === "building"} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 text-[11px] text-white/75 hover:bg-white/[.08] disabled:opacity-50"><Eye size={14} />Preview Changes</button>
              <button type="button" onClick={applyChanges} className="inline-flex h-9 items-center gap-2 rounded-lg bg-violet-300 px-3 text-[11px] font-semibold text-[#130c1b] hover:bg-violet-200"><Check size={14} />Apply Changes</button>
              <button type="button" onClick={() => void generateWebsite(lastEditPrompt)} disabled={busy !== null || !lastEditPrompt} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-[11px] text-white/55 hover:bg-white/[.05] disabled:opacity-40"><RefreshCw size={13} />Regenerate</button>
            </div>
          </div>}
        </section>

        <section className="grid min-h-[680px] gap-4 xl:grid-cols-[minmax(300px,.82fr)_minmax(0,1.18fr)]">
          <div className="glass flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-white/[.07]">
            <div className="flex h-12 items-center justify-between border-b border-white/[.07] px-4">
              <span className="flex items-center gap-2 text-xs font-medium text-white/75"><Code2 size={14} className="text-violet-200" />Project files</span>
              {undoSnapshot && <button type="button" onClick={undoChanges} className="inline-flex items-center gap-1.5 text-[10px] text-white/50 hover:text-white"><Undo2 size={13} />Undo Last Change</button>}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-[130px_minmax(0,1fr)] sm:grid-cols-[170px_minmax(0,1fr)]">
              <div className="overflow-y-auto border-r border-white/[.07] bg-black/10 p-2">
                {files.map((file) => <button type="button" key={file.path} onClick={() => setSelectedFile(file.path)} title={file.path} className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left font-mono text-[9px] transition ${selectedFile === file.path ? "bg-violet-200/[.09] text-violet-100" : "text-white/45 hover:bg-white/[.04] hover:text-white/80"}`}><FileCode2 size={12} className="shrink-0" /><span className="min-w-0 truncate">{file.path}</span></button>)}
              </div>
              <div className="min-w-0 overflow-hidden">
                <div className="flex h-9 items-center justify-between border-b border-white/[.06] px-3"><span className="truncate font-mono text-[10px] text-white/45">{selectedFile}</span><span className="text-[9px] text-white/25">{currentFileEditable ? "Editable source" : "Builder-managed"}</span></div>
                {currentFile ? <CodeMirror key={selectedFile} value={currentFile.content} height="510px" theme="dark" extensions={extensions} editable={currentFileEditable} readOnly={!currentFileEditable} onChange={(value) => { if (!currentFileEditable) return; setIsSaved(false); updateProjectFiles(files.map((file) => file.path === selectedFile ? { ...file, content: value } : file)); }} basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true }} className="builder-code-editor text-[11px]" /> : <div className="p-4 text-xs text-white/40">Select a project file to edit.</div>}
              </div>
            </div>
          </div>

          <div className="glass flex min-h-[560px] min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[.07]">
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-white/[.07] px-3 sm:px-4">
              <span className="flex items-center gap-2 text-xs font-medium text-white/75"><Eye size={14} className="text-violet-200" />Live preview{previewingCandidate && <span className="rounded-full bg-violet-200/[.1] px-2 py-0.5 text-[9px] text-violet-100">proposed</span>}</span>
              <div className="flex items-center gap-1">
                {(["desktop", "tablet", "mobile"] as const).map((mode) => {
                  const Icon = mode === "desktop" ? Monitor : mode === "tablet" ? Tablet : Smartphone;
                  return <button type="button" key={mode} aria-label={`${mode} preview`} aria-pressed={previewMode === mode} onClick={() => setPreviewMode(mode)} className={`grid size-8 place-items-center rounded-lg transition ${previewMode === mode ? "bg-violet-200/[.12] text-violet-100" : "text-white/40 hover:bg-white/[.05] hover:text-white/80"}`}><Icon size={15} /></button>;
                })}
                <button type="button" aria-label="Refresh preview" onClick={() => void refreshPreview()} disabled={buildState === "building"} className="ml-1 grid size-8 place-items-center rounded-lg text-white/45 transition hover:bg-white/[.05] hover:text-white disabled:opacity-40"><RefreshCw size={14} className={buildState === "building" ? "animate-spin" : ""} /></button>
                {previewingCandidate && <button type="button" onClick={() => { setPreviewingCandidate(false); setPreviewKey((key) => key + 1); }} className="ml-1 inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 px-2 text-[9px] text-white/55 hover:bg-white/[.05]">Current</button>}
              </div>
            </div>
            <div className="flex min-h-[500px] flex-1 flex-col bg-[#09070d] p-2 sm:p-3">
              {buildState === "error" && <div role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-rose-300/15 bg-rose-300/[.06] p-2.5 text-[10px] leading-5 text-rose-100/80"><AlertTriangle size={14} className="mt-0.5 shrink-0" /><span>{buildError}</span></div>}
              {runtimeError && <div role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[.06] p-2.5 text-[10px] leading-5 text-amber-100/80"><AlertTriangle size={14} className="mt-0.5 shrink-0" /><span>Website runtime error: {runtimeError}</span></div>}
              {buildWarnings.map((warning, index) => <p key={`${index}-${warning}`} className="mb-2 text-[9px] text-amber-100/65">{warning}</p>)}
              <div className="flex flex-1 items-start justify-center overflow-auto rounded-xl border border-white/[.06] bg-white/[.02] p-2">
                {activeDocument ? <iframe ref={iframeRef} key={previewKey} title={`${projectName} live website preview`} srcDoc={activeDocument} sandbox="allow-scripts" className="min-h-[475px] rounded-lg bg-white shadow-[0_12px_50px_rgba(0,0,0,.35)]" style={{ width: previewWidths[previewMode], maxWidth: "100%" }} /> : <div className="flex min-h-[475px] w-full flex-col items-center justify-center gap-3 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><LoaderCircle size={20} className={buildState === "building" ? "animate-spin" : ""} /></span><p className="text-xs text-white/45">{buildState === "building" ? "Compiling your website..." : "The preview will appear here."}</p></div>}
              </div>
              <div className="flex items-center justify-between gap-3 px-1 pt-2 text-[9px] text-white/30"><span>{previewMode === "desktop" ? "Responsive desktop" : previewMode === "tablet" ? "768 px tablet viewport" : "390 px mobile viewport"}</span><span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-emerald-300/70" />isolated preview</span></div>
            </div>
          </div>
        </section>

        <section className="glass rounded-2xl border border-white/[.07] p-4 sm:p-5">
          <div className="flex items-center gap-2"><Rocket size={16} className="text-violet-200" /><h2 className="text-sm font-medium text-white">Deployment preparation</h2></div>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-white/[.07] bg-white/[.02] p-3.5">
              <p className="text-xs font-medium text-white/80">Vercel-ready source</p>
              <p className="mt-1.5 text-[11px] leading-5 text-white/45">The download contains a Vite + React project with install, development, and production build scripts. Run <code className="rounded bg-white/[.06] px-1 py-0.5 text-violet-100/80">npm install</code>, then <code className="rounded bg-white/[.06] px-1 py-0.5 text-violet-100/80">npm run build</code> before deployment.</p>
              <p className="mt-2 text-[10px] text-white/35">No deployment has been performed. Import the downloaded project into Vercel with output directory <code>dist</code>.</p>
            </div>
            <div className="rounded-xl border border-white/[.07] bg-white/[.02] p-3.5">
              <p className="text-xs font-medium text-white/80">Environment references</p>
              {missingEnvironment.length ? <p className="mt-1.5 text-[11px] leading-5 text-amber-100/75">The source references {missingEnvironment.join(", ")}. Configure required values only in your own deployment settings; do not add secrets to client-side source.</p> : <p className="mt-1.5 text-[11px] leading-5 text-white/45">No environment variables are referenced by the generated client source.</p>}
              <button type="button" onClick={() => void refreshPreview()} disabled={!project || buildState === "building"} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-[10px] text-white/65 hover:bg-white/[.05] disabled:opacity-45"><Play size={12} />{buildState === "ready" ? "Preview bundle validated" : "Validate preview bundle"}</button>
              <p className="mt-2 text-[9px] leading-4 text-white/30">This checks the isolated browser preview bundle; it does not claim a production build or deployment has completed.</p>
            </div>
          </div>
        </section>
      </>}
      {!loaded && <div className="pointer-events-none fixed inset-0 z-20 grid place-items-center bg-[#09070d]/30"><div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#16111e] px-4 py-3 text-xs text-white/65"><LoaderCircle size={15} className="animate-spin" />Loading workspace...</div></div>}
    </div>
  );
}
