"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowDown, ArrowUp, Download, FileText, LoaderCircle, Plus, Presentation, Save, Search, Trash2, X } from "lucide-react";
import type { PresentationDeck, PresentationSlide, PresentationTheme } from "@/lib/presentation-store";
import { createPresentationHtml, createPresentationMarkdown, presentationFileName } from "@/lib/presentation-export";

type StudioDeck = PresentationDeck | (Omit<PresentationDeck, "createdAt" | "updatedAt"> & { createdAt?: string; updatedAt?: string });
type ApiResponse = { presentation?: PresentationDeck; presentations?: PresentationDeck[]; error?: string };
const themeStyles: Record<PresentationTheme, string> = {
  violet: "bg-[radial-gradient(ellipse_at_top_right,rgba(168,85,247,.22),transparent_58%),linear-gradient(145deg,#160e23,#0a0a13)] text-white",
  midnight: "bg-[radial-gradient(ellipse_at_top_right,rgba(56,189,248,.18),transparent_58%),linear-gradient(145deg,#0b1725,#080b12)] text-white",
  light: "bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,.13),transparent_58%),linear-gradient(145deg,#fff,#eff2f8)] text-slate-900",
};

async function readResponse(response: Response): Promise<ApiResponse> {
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json" && !contentType?.endsWith("+json")) {
    throw new Error(`Presentation Studio returned an unexpected response (HTTP ${response.status}).`);
  }
  try {
    return await response.json() as ApiResponse;
  } catch {
    throw new Error("Presentation Studio returned invalid JSON.");
  }
}

function createSlideId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function downloadText(fileName: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PresentationStudio() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [search, setSearch] = useState("");
  const [decks, setDecks] = useState<PresentationDeck[]>([]);
  const [deck, setDeck] = useState<StudioDeck | null>(null);
  const [selectedSlideId, setSelectedSlideId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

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
        const response = await fetch("/api/presentations", { cache: "no-store" });
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error || "Your presentations could not be loaded.");
        if (!active) return;
        const savedDecks = data.presentations ?? [];
        setDecks(savedDecks);
        if (savedDecks[0]) {
          setDeck(savedDecks[0]);
          setSelectedSlideId(savedDecks[0].slides[0].id);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Your presentations could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const visibleDecks = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return decks.filter((entry) => !term || entry.title.toLocaleLowerCase().includes(term));
  }, [decks, search]);
  const selectedSlide = deck?.slides.find((slide) => slide.id === selectedSlideId) ?? deck?.slides[0] ?? null;

  function canLeaveDeck() {
    return !dirty || window.confirm("Discard your unsaved presentation changes?");
  }

  function createDeck() {
    if (!canLeaveDeck()) return;
    const slide: PresentationSlide = { id: createSlideId(), title: "Title slide", content: "" };
    setDeck({ id: "", title: "", theme: "violet", slides: [slide] });
    setSelectedSlideId(slide.id);
    setDirty(false);
    setPreview(false);
    setError("");
    setNotice("");
    window.setTimeout(() => titleRef.current?.focus(), 0);
  }

  function openDeck(nextDeck: PresentationDeck) {
    if (deck?.id === nextDeck.id || !canLeaveDeck()) return;
    setDeck(nextDeck);
    setSelectedSlideId(nextDeck.slides[0]?.id ?? "");
    setDirty(false);
    setPreview(true);
    setError("");
    setNotice("");
  }

  function updateDeck(patch: Partial<Pick<PresentationDeck, "title" | "theme">>) {
    setDeck((current) => current ? { ...current, ...patch } : current);
    setDirty(true);
    setNotice("");
  }

  function updateSlide(slideId: string, patch: Partial<PresentationSlide>) {
    setDeck((current) => current ? {
      ...current,
      slides: current.slides.map((slide) => slide.id === slideId ? { ...slide, ...patch } : slide),
    } : current);
    setDirty(true);
    setNotice("");
  }

  function addSlide() {
    if (!deck || deck.slides.length >= 100) return;
    const slide = { id: createSlideId(), title: `Slide ${deck.slides.length + 1}`, content: "" };
    setDeck({ ...deck, slides: [...deck.slides, slide] });
    setSelectedSlideId(slide.id);
    setDirty(true);
    setPreview(false);
  }

  function moveSlide(slideId: string, direction: -1 | 1) {
    if (!deck) return;
    const index = deck.slides.findIndex((slide) => slide.id === slideId);
    const target = index + direction;
    if (target < 0 || target >= deck.slides.length) return;
    const slides = [...deck.slides];
    [slides[index], slides[target]] = [slides[target], slides[index]];
    setDeck({ ...deck, slides });
    setDirty(true);
  }

  function removeSlide(slide: PresentationSlide) {
    if (!deck || deck.slides.length < 2) return;
    if (!window.confirm(`Delete slide "${slide.title}"?`)) return;
    const slides = deck.slides.filter((entry) => entry.id !== slide.id);
    setDeck({ ...deck, slides });
    if (selectedSlideId === slide.id) setSelectedSlideId(slides[0].id);
    setDirty(true);
  }

  async function saveDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deck || !selectedSlide) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const creating = !deck.id;
      const response = await fetch("/api/presentations", {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating
          ? { title: deck.title, theme: deck.theme, slides: deck.slides }
          : { id: deck.id, title: deck.title, theme: deck.theme, slides: deck.slides }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.presentation) throw new Error(data.error || "The presentation could not be saved.");
      setDeck(data.presentation);
      setDecks((current) => [data.presentation!, ...current.filter((entry) => entry.id !== data.presentation!.id)]
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
      setDirty(false);
      setNotice(creating ? "Presentation created and saved." : "Presentation changes saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The presentation could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteDeck(target: PresentationDeck) {
    const warning = deck?.id === target.id && dirty
      ? `Delete "${target.title}" and discard its unsaved changes? This cannot be undone.`
      : `Permanently delete "${target.title}"? This cannot be undone.`;
    if (!window.confirm(warning)) return;
    setDeletingId(target.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/presentations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "The presentation could not be deleted.");
      const remaining = decks.filter((entry) => entry.id !== target.id);
      setDecks(remaining);
      if (deck?.id === target.id) {
        setDeck(remaining[0] ?? null);
        setSelectedSlideId(remaining[0]?.slides[0]?.id ?? "");
        setDirty(false);
      }
      setNotice("Presentation deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The presentation could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  function exportDeck(format: "html" | "markdown") {
    if (!deck || !deck.title.trim()) return;
    const name = presentationFileName(deck.title);
    if (format === "html") {
      downloadText(`${name}.html`, createPresentationHtml(deck), "text/html;charset=utf-8");
    } else {
      downloadText(`${name}.md`, createPresentationMarkdown(deck), "text/markdown;charset=utf-8");
    }
  }

  return <div className="mx-auto w-full max-w-[1500px] space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><Presentation size={19} /></span><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/70">WORKSPACE</p><h1 className="mt-1 text-xl font-semibold text-white sm:text-2xl">Presentation Studio</h1></div></div>{authenticated && <button type="button" onClick={createDeck} className="inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={13} />New presentation</button>}</header>

    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/[.07] p-3 text-xs text-rose-100"><X size={15} className="mt-0.5 shrink-0" /><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="ml-auto text-rose-100/60 hover:text-white">×</button></div>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200/15 bg-emerald-200/[.04] px-3 py-2 text-xs text-emerald-100/75">{notice}</p>}

    {!authenticated && !loading && <section className="glass flex min-h-64 flex-col items-center justify-center rounded-2xl border border-white/[.07] px-5 text-center"><span className="grid size-12 place-items-center rounded-2xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><Presentation size={20} /></span><h2 className="mt-4 text-sm font-semibold text-white">Sign in to save presentations</h2><p className="mt-2 max-w-md text-xs leading-5 text-white/45">Your presentation drafts are private to your Google account.</p><button type="button" onClick={() => void signIn("google", { callbackUrl: "/app/presentations" })} className="mt-4 inline-flex h-9 items-center rounded-xl bg-violet-300 px-3.5 text-xs font-semibold text-[#130c1b] hover:bg-violet-200">Continue with Google</button></section>}

    {loading ? <div className="glass flex min-h-64 items-center justify-center gap-2 rounded-2xl border border-white/[.07] text-xs text-white/50"><LoaderCircle size={15} className="animate-spin" />Loading presentations...</div> : authenticated && <div className="grid gap-4 xl:grid-cols-[270px_minmax(0,1fr)]">
      <aside className="glass flex min-h-64 flex-col rounded-2xl border border-white/[.07] p-3"><label className="relative block"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search presentations" placeholder="Search presentations" className="h-9 w-full rounded-lg border border-white/[.07] bg-white/[.02] pl-8 pr-2 text-[10px] text-white outline-none placeholder:text-white/25" /></label><div className="mt-3 flex-1 space-y-1">{visibleDecks.map((entry) => <div key={entry.id} className={`group flex items-start gap-2 rounded-xl border p-2.5 ${deck?.id === entry.id ? "border-violet-200/15 bg-violet-200/[.04]" : "border-transparent hover:bg-white/[.02]"}`}><button type="button" onClick={() => openDeck(entry)} className="min-w-0 flex-1 text-left"><span className="block truncate text-[10px] font-medium text-white/70">{entry.title}</span><span className="mt-1 block text-[9px] text-white/30">{entry.slides.length} slides · {new Date(entry.updatedAt).toLocaleDateString()}</span></button><button type="button" onClick={() => void deleteDeck(entry)} disabled={deletingId === entry.id} aria-label={`Delete ${entry.title}`} className="grid size-7 shrink-0 place-items-center rounded text-white/25 hover:bg-rose-100/[.06] hover:text-rose-100 disabled:opacity-40"><Trash2 size={12} /></button></div>)}{!visibleDecks.length && <div className="px-3 py-8 text-center text-[10px] text-white/35">{search ? "No presentations match your search." : "Your saved presentations appear here."}</div>}</div><p className="mt-3 border-t border-white/[.06] pt-3 text-[9px] text-white/30">{decks.length} saved presentation{decks.length === 1 ? "" : "s"}</p></aside>

      <main className="min-w-0">
        {!deck ? <section className="glass flex min-h-[480px] flex-col items-center justify-center rounded-2xl border border-white/[.07] p-5 text-center"><Presentation size={23} className="text-violet-200/45" /><h2 className="mt-3 text-sm font-medium text-white/75">Start a presentation</h2><p className="mt-1 max-w-md text-[10px] leading-5 text-white/35">Create slides, arrange their order, and export a self-contained HTML deck or Markdown outline.</p><button type="button" onClick={createDeck} className="mt-4 inline-flex h-9 items-center gap-2 rounded-xl bg-violet-300 px-3 text-[10px] font-semibold text-[#130c1b] hover:bg-violet-200"><Plus size={13} />Create presentation</button></section>
          : <form onSubmit={(event) => void saveDeck(event)} className="space-y-4">
            <section className="glass rounded-2xl border border-white/[.07] p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><label className="sr-only" htmlFor="presentation-title">Presentation title</label><input ref={titleRef} id="presentation-title" required maxLength={160} value={deck.title} onChange={(event) => updateDeck({ title: event.target.value })} placeholder="Untitled presentation" className="min-w-48 flex-1 bg-transparent text-sm font-medium text-white outline-none placeholder:text-white/25" /><div className="flex flex-wrap items-center gap-1.5"><label className="sr-only" htmlFor="presentation-theme">Presentation theme</label><select id="presentation-theme" value={deck.theme} onChange={(event) => updateDeck({ theme: event.target.value as PresentationTheme })} className="h-8 rounded-lg border border-white/[.08] bg-[#17121f] px-2 text-[9px] text-white/65 outline-none"><option value="violet">Violet</option><option value="midnight">Midnight</option><option value="light">Light</option></select><button type="button" onClick={() => setPreview((current) => !current)} className="h-8 rounded-lg border border-white/[.08] px-2.5 text-[9px] text-white/55 hover:bg-white/[.04]">{preview ? "Edit slide" : "Preview slide"}</button><button type="submit" disabled={saving || !dirty || !deck.title.trim() || deck.slides.some((slide) => !slide.title.trim())} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-violet-300 px-2.5 text-[9px] font-semibold text-[#130c1b] hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-45">{saving ? <LoaderCircle size={11} className="animate-spin" /> : <Save size={11} />}{saving ? "Saving" : "Save"}</button></div></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[.06] pt-3"><div className="flex items-center gap-2 text-[9px] text-white/30">{dirty ? <span className="text-amber-100/60">Unsaved changes</span> : <span>{deck.id ? `Updated ${new Date(deck.updatedAt ?? "").toLocaleString()}` : "New unsaved presentation"}</span>}<span>·</span><span>{deck.slides.length} / 100 slides</span></div><div className="flex items-center gap-1.5"><button type="button" onClick={() => exportDeck("html")} disabled={!deck.title.trim()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[9px] text-white/55 hover:bg-white/[.04] disabled:opacity-40"><Download size={11} />Export HTML</button><button type="button" onClick={() => exportDeck("markdown")} disabled={!deck.title.trim()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[.08] px-2.5 text-[9px] text-white/55 hover:bg-white/[.04] disabled:opacity-40"><FileText size={11} />Export Markdown</button></div></div></section>

            <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]"><aside className="glass h-fit rounded-2xl border border-white/[.07] p-3"><div className="flex items-center justify-between gap-2"><h2 className="text-[10px] font-medium text-white/65">Slides</h2><button type="button" onClick={addSlide} disabled={deck.slides.length >= 100} aria-label="Add slide" className="grid size-7 place-items-center rounded-lg border border-white/[.08] text-white/55 hover:bg-white/[.04] disabled:opacity-40"><Plus size={13} /></button></div><div className="mt-2 space-y-1.5">{deck.slides.map((slide, index) => <div key={slide.id} className={`flex items-center gap-1 rounded-xl border p-1.5 ${selectedSlide?.id === slide.id ? "border-violet-200/15 bg-violet-200/[.04]" : "border-transparent hover:bg-white/[.02]"}`}><button type="button" onClick={() => setSelectedSlideId(slide.id)} className="min-w-0 flex-1 text-left"><span className="block text-[8px] text-white/30">SLIDE {index + 1}</span><span className="mt-1 block truncate text-[10px] text-white/65">{slide.title}</span></button><button type="button" onClick={() => { setSelectedSlideId(slide.id); moveSlide(slide.id, -1); }} disabled={index === 0} aria-label={`Move slide ${index + 1} up`} className="grid size-6 shrink-0 place-items-center rounded text-white/25 hover:bg-white/[.05] disabled:opacity-20"><ArrowUp size={11} /></button><button type="button" onClick={() => { setSelectedSlideId(slide.id); moveSlide(slide.id, 1); }} disabled={index === deck.slides.length - 1} aria-label={`Move slide ${index + 1} down`} className="grid size-6 shrink-0 place-items-center rounded text-white/25 hover:bg-white/[.05] disabled:opacity-20"><ArrowDown size={11} /></button><button type="button" onClick={() => removeSlide(slide)} disabled={deck.slides.length < 2} aria-label={`Delete slide ${slide.title}`} className="grid size-6 shrink-0 place-items-center rounded text-white/25 hover:bg-rose-100/[.06] hover:text-rose-100 disabled:opacity-20"><X size={11} /></button></div>)}</div></aside>

              {selectedSlide && <section className="glass min-h-[390px] rounded-2xl border border-white/[.07] p-4 sm:p-5">{preview ? <div className={`flex min-h-[350px] flex-col justify-center rounded-xl border border-white/[.06] px-6 py-10 sm:px-10 ${themeStyles[deck.theme]}`}><p className="text-[9px] font-medium uppercase tracking-[.18em] opacity-55">OMNIA AI · SLIDE {deck.slides.findIndex((slide) => slide.id === selectedSlide.id) + 1}</p><h2 className="mt-5 text-2xl font-semibold tracking-tight sm:text-4xl">{selectedSlide.title}</h2><div className="mt-4 max-w-3xl text-xs leading-6 opacity-75"><ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedSlide.content || "Add content to preview this slide."}</ReactMarkdown></div></div>
                : <div className="space-y-4"><label className="grid gap-1.5 text-[10px] text-white/50">Slide title<input autoFocus maxLength={120} required value={selectedSlide.title} onChange={(event) => updateSlide(selectedSlide.id, { title: event.target.value })} placeholder="Slide title" className="h-10 rounded-xl border border-white/[.08] bg-black/15 px-3 text-xs text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /></label><label className="grid gap-1.5 text-[10px] text-white/50">Slide content <span className="text-white/30">Markdown supported</span><textarea maxLength={8000} rows={12} value={selectedSlide.content} onChange={(event) => updateSlide(selectedSlide.id, { content: event.target.value })} placeholder={"Add your points or speaker context...\n\n- First point\n- Second point"} className="min-h-56 resize-y rounded-xl border border-white/[.08] bg-black/15 px-3 py-3 text-xs leading-6 text-white outline-none placeholder:text-white/25 focus:border-violet-200/25" /></label><p className="text-right text-[9px] text-white/25">{selectedSlide.content.length.toLocaleString()} / 8,000 characters</p></div>}</section>}
            </div>
            <p className="px-1 text-[9px] leading-4 text-white/30">Exports: self-contained HTML (also printable to PDF from your browser) and Markdown outline. PowerPoint export is not currently supported.</p>
          </form>}
      </main>
    </div>}
  </div>;
}
