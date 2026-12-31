"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowRight, ArrowUp, BookOpen, Bot, Code2, Compass, FileText, FolderKanban, ImagePlus, MessageSquareText, PenLine, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import { AI_MODES, type AiMode } from "@/lib/ai/modes";
import type { GuestChat } from "@/lib/guest-storage";
import { AiOrb } from "@/components/ai-orb";

type Account = { name: string; email: string; image: string };
type WorkspaceStatus = "checking" | "ready" | "unavailable";
type WorkspaceConfig = { geminiConfigured?: boolean; imageGenerationConfigured?: boolean; chatModel?: string; imageModel?: string };

const studios = [
  { title: "Projects", detail: "Organize work and project files", href: "/app/projects", icon: FolderKanban, tone: "text-orange-100" },
  { title: "Image Studio", detail: "Create original visuals", href: "/app/chat?studio=image", icon: ImagePlus, tone: "text-orange-100" },
  { title: "Writing Studio", detail: "Draft, refine, translate", href: "/app/chat?mode=writer", icon: PenLine, tone: "text-sky-200" },
  { title: "Coding Studio", detail: "Build, debug, review", href: "/app/chat?mode=developer", icon: Code2, tone: "text-sky-200" },
  { title: "Deep Research", detail: "Search and cite real sources", href: "/app/research", icon: Compass, tone: "text-sky-200" },
  { title: "Documents", detail: "Write, organize and save", href: "/app/documents", icon: FileText, tone: "text-orange-100" },
  { title: "Knowledge library", detail: "Review files and reference sources", href: "/app/library", icon: BookOpen, tone: "text-sky-200" },
  { title: "Prompts & flows", detail: "Save prompts and run workflows", href: "/app/automation", icon: Workflow, tone: "text-sky-200" },
];

const mobileActions = [
  { label: "Outline a proposal", prompt: "Help me outline a clear proposal." },
  { label: "Explore an idea", prompt: "Help me explore this idea and identify a useful next step." },
  { label: "Plan my week", prompt: "Help me plan my week around these priorities." },
  { label: "Talk it through", prompt: "Help me think through a decision." },
];

export function WorkspaceHome() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [chats, setChats] = useState<GuestChat[]>([]);
  const [chatCount, setChatCount] = useState(0);
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<AiMode>("general");
  const [status, setStatus] = useState<WorkspaceStatus>("checking");
  const [imageReady, setImageReady] = useState(false);
  const [chatModel, setChatModel] = useState("");
  const [imageModel, setImageModel] = useState("");
  const [historyNotice, setHistoryNotice] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/account/session", { cache: "no-store" }).then(async (response) => {
        if (!response.ok) throw new Error("Account status could not be loaded.");
        return response.json() as Promise<{ authenticated?: boolean; account?: Account }>;
      }),
      fetch("/api/config", { cache: "no-store" }).then(async (response) => {
        if (!response.ok) throw new Error("AI status could not be loaded.");
        return response.json() as Promise<WorkspaceConfig>;
      }),
    ]).then(async ([session, config]) => {
      if (!active) return;
      setAccount(session.authenticated && session.account ? session.account : null);
      setStatus(config.geminiConfigured ? "ready" : "unavailable");
      setImageReady(Boolean(config.imageGenerationConfigured));
      setChatModel(config.chatModel ?? "");
      setImageModel(config.imageModel ?? "");
      if (!session.authenticated) return;
      try {
        const response = await fetch("/api/account/chats", { cache: "no-store" });
        if (!response.ok) throw new Error("Recent conversations could not be loaded.");
        const data = await response.json() as { chats?: GuestChat[] };
        if (!active) return;
        const recentChats = Array.isArray(data.chats)
          ? data.chats.slice().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
          : [];
        setChats(recentChats.slice(0, 5));
        setChatCount(recentChats.length);
      } catch (reason) {
        console.error("Recent conversations could not be loaded.", reason);
        if (active) setHistoryNotice("Recent conversations could not be loaded. Try again later.");
      }
    }).catch((reason: unknown) => {
      console.error("Workspace configuration could not be loaded.", reason);
      if (!active) return;
      setStatus("unavailable");
      setHistoryNotice("Workspace status could not be reached. You can still open a chat.");
    });
    return () => { active = false; };
  }, []);

  function openChat(nextPrompt = prompt, selectedMode = mode, imageStudio = false) {
    const params = new URLSearchParams();
    if (imageStudio) params.set("studio", "image");
    else params.set("mode", selectedMode);
    if (nextPrompt.trim()) params.set("prompt", nextPrompt.trim().slice(0, 2000));
    router.push(`/app/chat?${params.toString()}`);
  }

  function submitPrompt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openChat();
  }

  const firstName = account?.name.trim().split(/\s+/)[0];
  const greeting = firstName ? `Good morning, ${firstName}.` : "Good morning.";
  const statusMessage = status === "checking"
    ? "Checking Gemini connection"
    : status === "ready"
      ? "Gemini is ready for text chat"
      : "Gemini is not configured for this workspace";

  return (
    <>
      <div className="home-mobile mx-auto flex max-w-[480px] flex-col gap-5 md:hidden">
        <header className="pt-1">
          <p className="text-[9px] font-semibold uppercase tracking-[.2em] text-orange-100/65">Today</p>
          <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-.035em]">{greeting}</h1>
          <p className="mt-2 text-[13px] leading-5 text-white/55">What would you like to work on today?</p>
        </header>

        <div className="flex justify-center py-1">
          <AiOrb className="size-40" />
        </div>

        <section aria-labelledby="mobile-start-heading">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="mobile-start-heading" className="text-[9px] font-semibold uppercase tracking-[.2em] text-orange-100/65">Start something</h2>
            <Sparkles size={13} className="text-orange-100/70" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {mobileActions.map(({ label, prompt: actionPrompt }, index) => (
              <button
                key={label}
                type="button"
                onClick={() => openChat(actionPrompt)}
                className={`flex min-h-[58px] items-center gap-2.5 rounded-2xl border px-3 text-left text-[11px] font-medium transition hover:-translate-y-0.5 ${index === 0 ? "border-orange-100/20 bg-orange-100/[.08] text-orange-50" : "border-white/[.09] bg-white/[.035] text-white/75 hover:border-sky-200/20"}`}
              >
                <span className={`grid size-6 shrink-0 place-items-center rounded-lg ${index === 0 ? "bg-orange-100/[.12] text-orange-100" : "bg-sky-200/[.08] text-sky-100"}`}>{index === 0 ? <Sparkles size={12} /> : <ArrowRight size={12} />}</span>
                {label}
              </button>
            ))}
          </div>
        </section>

        <form onSubmit={submitPrompt} className="home-composer rounded-2xl border border-white/[.12] bg-[#0d1421]/90 p-2 shadow-[0_14px_45px_rgba(0,0,0,.25)] backdrop-blur-xl">
          <label htmlFor="home-prompt-mobile" className="sr-only">Ask OMNIA anything</label>
          <textarea
            id="home-prompt-mobile"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Ask OMNIA anything..."
            className="min-h-[52px] w-full resize-y bg-transparent px-3 py-2 text-[12px] leading-5 text-white outline-none placeholder:text-white/35"
          />
          <div className="flex items-center justify-between border-t border-white/[.07] px-1 pt-1.5">
            <label htmlFor="home-mode-mobile" className="sr-only">Choose an AI mode</label>
            <select id="home-mode-mobile" value={mode} onChange={(event) => setMode(event.target.value as AiMode)} className="h-8 max-w-[190px] rounded-lg bg-transparent px-2 text-[10px] text-white/55 outline-none focus-visible:ring-1 focus-visible:ring-sky-200/50">
              {Object.entries(AI_MODES).map(([key, item]) => <option key={key} value={key} className="bg-[#111a2a] text-white">{item.label}</option>)}
            </select>
            <button type="submit" disabled={!prompt.trim()} aria-label="Open chat" className="grid size-9 place-items-center rounded-xl bg-gradient-to-r from-[#ffd0a5] to-[#ff9f68] text-[#17131a] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"><ArrowUp size={16} /></button>
          </div>
        </form>

        {status === "unavailable" && <p role="status" className="rounded-xl border border-amber-100/15 bg-amber-100/[.04] px-3 py-2 text-[10px] leading-4 text-amber-50/70">Gemini is not configured. <Link href="/settings" className="underline underline-offset-2">View setup details</Link>.</p>}
      </div>

      <div className="home-desktop mx-auto hidden max-w-[1480px] md:block">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-white/[.08] pb-5">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[10px] font-medium uppercase tracking-[.18em] text-white/40"><span className="size-1.5 rounded-full bg-sky-200 shadow-[0_0_10px_rgba(90,153,255,.6)]" />OMNIA AI <span className="text-white/20">/</span> Personal workspace</p>
            <h1 className="text-[27px] font-semibold tracking-[-.035em] sm:text-[32px]">Your work, in view.</h1>
            <p className="mt-1 text-[12px] text-white/45">Pick up a project, start a draft, or ask OMNIA for help.</p>
          </div>
          <button type="button" onClick={() => openChat("", "general")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffd0a5] to-[#ff9f68] px-4 text-[11px] font-semibold text-[#17131a] transition hover:brightness-110"><Sparkles size={14} />New workspace item</button>
        </header>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_284px]">
          <main className="min-w-0">
            <section className="home-overview-hero relative overflow-hidden rounded-[24px] border border-white/[.1] p-5 sm:p-7">
              <div className="relative z-10 max-w-[640px]">
                <p className="text-[9px] font-semibold uppercase tracking-[.2em] text-orange-100/70">Workspace / Overview</p>
                <h2 className="mt-3 max-w-xl text-[24px] font-semibold leading-tight tracking-[-.03em] sm:text-[30px]">Start with the work that matters.</h2>
                <p className="mt-2 max-w-lg text-[12px] leading-5 text-white/55">{account ? "Your private workspace is ready. Continue a conversation or choose a focused studio." : "Guest work stays temporary. Start a conversation or choose a focused studio."}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={() => openChat()} className="inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffd0a5] to-[#ff9f68] px-3.5 text-[10px] font-semibold text-[#17131a] transition hover:brightness-110"><MessageSquareText size={13} />Start a conversation</button>
                  <Link href="/app/projects" className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/[.12] bg-white/[.04] px-3.5 text-[10px] text-white/75 transition hover:bg-white/[.08]"><FileText size={13} />Open projects</Link>
                </div>
              </div>
              <AiOrb className="pointer-events-none absolute -right-5 top-1/2 hidden size-44 -translate-y-1/2 opacity-80 sm:block lg:right-8 lg:size-52" />
            </section>

            <section className="mt-6" aria-labelledby="workspace-studios-heading">
              <div className="mb-3 flex items-end justify-between gap-3">
                <div><p className="text-[9px] font-medium uppercase tracking-[.18em] text-white/35">Workspace studio</p><h2 id="workspace-studios-heading" className="mt-1 text-[14px] font-semibold">Choose a direction</h2></div>
                <span className="text-[9px] text-white/35">Available tools</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {studios.map(({ title, detail, href, icon: Icon, tone }) => (
                  <Link key={title} href={href} className="home-studio-card group flex min-h-[74px] items-center gap-3 rounded-2xl border border-white/[.085] bg-white/[.025] p-3.5 transition duration-200 hover:-translate-y-0.5 hover:border-orange-100/20 hover:bg-white/[.045]">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl border border-white/[.08] bg-white/[.04] ${tone}`}><Icon size={16} /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold text-white/85">{title}</span><span className="mt-1 block truncate text-[9px] text-white/40">{detail}</span></span>
                    <ArrowRight size={13} className="shrink-0 text-white/25 transition group-hover:translate-x-0.5 group-hover:text-orange-100" />
                  </Link>
                ))}
              </div>
            </section>

            <section className="mt-6 rounded-2xl border border-white/[.08] bg-white/[.02] p-4 sm:p-5" aria-labelledby="recent-work-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-[9px] font-medium uppercase tracking-[.17em] text-white/35">Personal workspace</p><h2 id="recent-work-heading" className="mt-1 text-[13px] font-semibold">Recent conversations</h2></div>
                {account && <Link href="/app/chat?focus=history" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] text-white/50 transition hover:bg-white/[.05] hover:text-white/85">View history <ArrowRight size={12} /></Link>}
              </div>
              {historyNotice && <p role="status" className="mt-3 rounded-lg border border-amber-100/10 bg-amber-100/[.035] px-3 py-2 text-[10px] text-amber-50/70">{historyNotice}</p>}
              {chats.length > 0 ? (
                <div className="mt-3 divide-y divide-white/[.06]">
                  {chats.slice(0, 4).map((chat) => (
                    <Link key={chat.id} href={`/app/chat?chat=${encodeURIComponent(chat.id)}`} className="flex min-h-12 items-center gap-3 py-2.5 transition hover:text-sky-100">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[.08] bg-white/[.035] text-sky-100/70"><MessageSquareText size={14} /></span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-medium text-white/75">{chat.title}</span><span className="mt-0.5 block text-[9px] text-white/35">{AI_MODES[chat.mode as AiMode]?.label ?? chat.mode} · {new Date(chat.updatedAt).toLocaleDateString()}</span></span>
                      <ArrowRight size={13} className="text-white/25" />
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="mt-3 flex flex-col items-center rounded-xl border border-dashed border-white/[.09] px-4 py-6 text-center">
                  <MessageSquareText size={18} className="text-white/30" />
                  <p className="mt-2 text-[10px] text-white/50">{account ? "Your conversations will appear here." : "Guest conversations are temporary and are not saved."}</p>
                  <button type="button" onClick={() => openChat("", "general")} className="mt-3 inline-flex items-center gap-1.5 text-[10px] text-orange-100/80 transition hover:text-orange-50">Start a new chat <ArrowRight size={12} /></button>
                </div>
              )}
            </section>
          </main>

          <aside className="hidden min-w-0 space-y-3 xl:block">
            <section className="rounded-2xl border border-white/[.09] bg-[#101827]/75 p-4">
              <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-white/40">Connection</p>
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/[.07] bg-white/[.025] p-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full border ${status === "ready" ? "border-sky-200/20 bg-sky-200/[.08] text-sky-100" : "border-amber-100/15 bg-amber-100/[.05] text-amber-100/80"}`}><Activity size={14} /></span>
                <span className="min-w-0"><span className="block text-[10px] font-semibold text-white/80">Gemini</span><span className="mt-1 block text-[9px] leading-4 text-white/40">{statusMessage}</span></span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/[.07] bg-white/[.025] px-3 py-2.5 text-[9px] text-white/50"><span className="flex items-center gap-2"><Bot size={13} className="text-sky-100" />Text model</span><span className="max-w-32 truncate text-right" title={chatModel}>{status === "ready" ? chatModel || "Configured on server" : "Not configured"}</span></div>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/[.07] bg-white/[.025] px-3 py-2.5 text-[9px] text-white/50"><span className="flex items-center gap-2"><ImagePlus size={13} className="text-orange-100" />Image model</span><span className="max-w-32 truncate text-right" title={imageModel}>{imageReady ? imageModel || "Configured" : "Not configured"}</span></div>
              {status === "unavailable" && <Link href="/settings" className="mt-3 flex items-start gap-2 rounded-xl border border-amber-100/10 bg-amber-100/[.035] p-3 text-[9px] leading-4 text-amber-50/65"><ShieldCheck size={13} className="mt-0.5 shrink-0" />View Gemini setup details in Settings.</Link>}
            </section>
            <section className="rounded-2xl border border-white/[.09] bg-[#101827]/75 p-4">
              <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-white/40">Workspace access</p>
              <p className="mt-2 text-[11px] font-medium text-white/75">{account ? "Signed in with Google" : "Guest session"}</p>
              <p className="mt-1 text-[9px] leading-4 text-white/40">{account ? `${chatCount} saved ${chatCount === 1 ? "conversation" : "conversations"}` : "Guest conversations stay temporary and are not stored."}</p>
            </section>
            <section className="rounded-2xl border border-white/[.09] bg-[#101827]/75 p-4">
              <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-white/40">Quick access</p>
              <div className="mt-2 grid">
                <Link href="/app/chat?focus=history" className="flex h-9 items-center gap-2 rounded-lg px-2 text-[10px] text-white/55 transition hover:bg-white/[.05] hover:text-white/85"><MessageSquareText size={13} />Conversation history<ArrowRight size={11} className="ml-auto" /></Link>
                <Link href="/app/projects" className="flex h-9 items-center gap-2 rounded-lg px-2 text-[10px] text-white/55 transition hover:bg-white/[.05] hover:text-white/85"><FileText size={13} />Projects<ArrowRight size={11} className="ml-auto" /></Link>
                <Link href="/app/automation" className="flex h-9 items-center gap-2 rounded-lg px-2 text-[10px] text-white/55 transition hover:bg-white/[.05] hover:text-white/85"><Workflow size={13} />Automations<ArrowRight size={11} className="ml-auto" /></Link>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}
