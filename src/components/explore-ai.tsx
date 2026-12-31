"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, BriefcaseBusiness, Code2, FileText, GraduationCap, Languages, Lightbulb, Search, Sparkles, Target, Telescope, WandSparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AI_MODES, type AiMode } from "@/lib/ai/modes";

const assistants: Array<{ mode: AiMode; description: string; icon: LucideIcon }> = [
  { mode: "writer", description: "Draft, revise, translate, or find a clearer way to say it while keeping your intent.", icon: FileText },
  { mode: "developer", description: "Generate and explain code, investigate bugs, and reason about maintainable solutions.", icon: Code2 },
  { mode: "research", description: "Structure a question, assess supplied evidence, and separate facts from uncertainty. Live web search is not configured here.", icon: Telescope },
  { mode: "business", description: "Compare business options, surface assumptions, and turn a goal into practical next steps.", icon: BriefcaseBusiness },
  { mode: "study", description: "Learn challenging ideas in steps with examples and clear explanations.", icon: GraduationCap },
  { mode: "translation", description: "Translate text while preserving meaning, tone, formatting, and nuance.", icon: Languages },
  { mode: "creative", description: "Explore original concepts and build on your creative direction.", icon: WandSparkles },
  { mode: "productivity", description: "Prioritize tasks, identify dependencies, and make manageable plans.", icon: Target },
  { mode: "file-assistant", description: "Ask focused questions about documents attached to a conversation.", icon: Lightbulb },
];

export function ExploreAI() {
  const [search, setSearch] = useState("");
  const visibleAssistants = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return assistants.filter(({ mode, description }) =>
      !term ||
      AI_MODES[mode].label.toLocaleLowerCase().includes(term) ||
      AI_MODES[mode].hint.toLocaleLowerCase().includes(term) ||
      description.toLocaleLowerCase().includes(term),
    );
  }, [search]);

  return <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
    <header>
      <p className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.19em] text-violet-100/65"><Sparkles size={13} />OMNIA AI ASSISTANTS</p>
      <h1 className="mt-2 text-2xl font-medium tracking-tight sm:text-[28px]">Explore AI</h1>
      <p className="mt-2 max-w-2xl text-xs leading-5 text-white/45">Choose a focused assistant. Each one uses its own instructions in OMNIA chat; conversations continue to follow your normal account and guest-session privacy behavior.</p>
    </header>

    <label className="relative block max-w-lg"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search assistants" aria-label="Search AI assistants" className="h-10 w-full rounded-xl border border-white/[.08] bg-white/[.025] pl-9 pr-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-violet-200/25" /></label>

    {visibleAssistants.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {visibleAssistants.map(({ mode, description, icon: Icon }) => <article key={mode} className="glass flex min-h-48 flex-col rounded-2xl border border-white/[.07] p-4 transition hover:border-violet-200/15">
        <span className="grid size-10 place-items-center rounded-xl border border-violet-200/10 bg-violet-200/[.05] text-violet-200"><Icon size={17} /></span>
        <h2 className="mt-4 text-sm font-medium text-white/85">{AI_MODES[mode].label}</h2>
        <p className="mt-1 text-[10px] leading-5 text-white/40">{description}</p>
        <Link href={`/app/chat?mode=${encodeURIComponent(mode)}`} className="mt-auto inline-flex h-9 items-center gap-2 self-start pt-3 text-[10px] font-medium text-violet-100/80 transition hover:text-violet-50">Open assistant <ArrowUpRight size={13} /></Link>
      </article>)}
    </div> : <div className="glass flex min-h-48 flex-col items-center justify-center rounded-2xl border border-white/[.07] text-center"><Search size={20} className="text-white/30" /><p className="mt-3 text-xs text-white/55">No assistants match that search.</p><button type="button" onClick={() => setSearch("")} className="mt-2 text-[10px] text-violet-100/70 hover:text-white">Clear search</button></div>}
  </div>;
}
