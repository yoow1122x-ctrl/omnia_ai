"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowRight, BookOpen, Command, Compass, FileText, FolderKanban, History, LayoutDashboard, LogIn, LogOut, Menu, MessageSquare, Plus, Search, Settings2, Sparkles, Star, UserRound, Workflow, X } from "lucide-react";
import { signIn, signOut as authSignOut } from "next-auth/react";
import { clearGuestSession } from "@/lib/guest-storage";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
};

type Account = { name: string; email: string; image: string };

const navigationGroups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Workspace",
    items: [
      { href: "/app", label: "Home", icon: LayoutDashboard },
      { href: "/app/chat", label: "Chat", icon: MessageSquare },
      { href: "/app/projects", label: "Projects", icon: FolderKanban },
    ],
  },
  {
    label: "Explore",
    items: [
      { href: "/app/research", label: "Research", icon: Compass },
      { href: "/app/documents", label: "Writing", icon: FileText },
      { href: "/app/library", label: "Knowledge", icon: BookOpen },
      { href: "/app/automation", label: "Prompts & flows", icon: Workflow },
    ],
  },
  {
    label: "Conversations",
    items: [
      { href: "/app/chat?focus=history", label: "History", icon: History },
      { href: "/app/chat?focus=favorites", label: "Saved answers", icon: Star },
    ],
  },
];

const mobileNavigation: NavItem[] = [
  { href: "/app", label: "Home", icon: LayoutDashboard },
  { href: "/app/chat", label: "Chat", icon: MessageSquare },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/settings", label: "You", icon: UserRound },
];

export function WorkspaceNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const commandInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/account/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Account status returned HTTP ${response.status}.`);
        return response.json() as Promise<{ authenticated?: boolean; account?: Account; isAdmin?: boolean }>;
      })
      .then((data) => {
        if (!active) return;
        setAccount(data.authenticated && data.account ? data.account : null);
        setIsAdmin(Boolean(data.authenticated && data.isAdmin === true));
      })
      .catch((reason: unknown) => {
        console.error("Workspace account status could not be loaded.", reason);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileOpen(false);
        setCommandOpen(true);
        setCommandQuery("");
      } else if (event.key === "Escape") {
        setCommandOpen(false);
        setProfileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (commandOpen) commandInput.current?.focus();
  }, [commandOpen]);

  const commands = useMemo(
    () => [
      ...navigationGroups.flatMap((group) => group.items),
      { href: "/app/chat?studio=image", label: "Create an image", icon: Sparkles },
      { href: "/app/chat?mode=developer", label: "Developer workspace", icon: Activity },
      { href: "/settings", label: "Settings", icon: Settings2 },
      ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: Activity }] : []),
    ],
    [isAdmin],
  );
  const matchingCommands = commands.filter((item) => item.label.toLowerCase().includes(commandQuery.trim().toLowerCase()));

  function isActive(item: NavItem) {
    const [route, query] = item.href.split("?");
    if (route !== pathname) return false;
    if (!query) return true;
    const target = new URLSearchParams(query);
    return [...target].every(([key, value]) => searchParams.get(key) === value);
  }

  function navigateTo(href: string) {
    setCommandOpen(false);
    setMobileOpen(false);
    router.push(href);
  }

  async function signOut() {
    setSignOutError("");
    if (account) {
      await authSignOut({ callbackUrl: "/" });
      return;
    }
    clearGuestSession();
    try {
      const response = await fetch("/api/guest/exit", { method: "POST" });
      if (!response.ok) throw new Error(`Guest session exit returned HTTP ${response.status}.`);
      window.location.assign("/login");
    } catch (reason) {
      console.error("Guest session could not be closed.", reason);
      setSignOutError("Could not close the guest session. Please try again.");
    }
  }

  function renderNavigation() {
    return navigationGroups.map((group) => (
      <section className="workspace-group" key={group.label}>
        <p className="workspace-group-label mb-2 px-3 text-[9px] font-semibold uppercase tracking-[.18em]">{group.label}</p>
        <nav aria-label={group.label} className="grid gap-1">
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = isActive({ href, label, icon: Icon });
            return (
              <Link
                key={href}
                href={href}
                title={label}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`workspace-rail-link ${active ? "workspace-rail-link--active" : ""}`}
              >
                <Icon size={17} strokeWidth={active ? 2 : 1.7} />
                <span className="workspace-rail-link__label truncate">{label}</span>
                {active && <span aria-hidden="true" className="workspace-rail-link__dot ml-auto size-1.5 rounded-full bg-orange-100 shadow-[0_0_10px_rgba(255,181,122,.8)]" />}
              </Link>
            );
          })}
        </nav>
      </section>
    ));
  }

  const avatar = account?.image ? (
    <Image src={account.image} alt="" width={34} height={34} unoptimized className="size-[34px] shrink-0 rounded-full border border-white/15 object-cover" />
  ) : (
    <span className="grid size-[34px] shrink-0 place-items-center rounded-full border border-orange-100/15 bg-gradient-to-br from-orange-100/25 to-sky-200/20 text-[11px] font-semibold text-white/85">{account?.name?.charAt(0).toUpperCase() ?? "G"}</span>
  );

  return (
    <>
      <header className="workspace-mobile-header md:hidden">
        <Link href="/app" aria-label="OMNIA AI home" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl border border-orange-100/15 bg-orange-100/[.07] text-orange-100"><Sparkles size={16} /></span>
          <span className="text-[12px] font-semibold tracking-[.15em]">OMNIA<span className="ml-1 text-[9px] font-medium tracking-[.2em] text-white/40">AI</span></span>
        </Link>
        <button type="button" onClick={() => setMobileOpen(true)} className="workspace-icon-button" aria-label="Open workspace navigation" aria-expanded={mobileOpen}><Menu size={17} /></button>
      </header>

      <aside className="workspace-sidebar hidden h-screen shrink-0 md:flex">
        <Link href="/app" aria-label="OMNIA AI home" className="workspace-brand">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-orange-100/15 bg-orange-100/[.07] text-orange-100"><Sparkles size={17} /></span>
          <span className="hidden min-w-0 flex-1 lg:block"><span className="block text-[12px] font-semibold tracking-[.15em]">OMNIA AI</span><span className="mt-1 block text-[9px] text-white/35">Personal workspace</span></span>
        </Link>

        <Link href="/app/chat" className="workspace-new-chat" title="Start a new conversation">
          <Plus size={16} />
          <span className="hidden lg:inline">New conversation</span>
        </Link>

        <button type="button" onClick={() => { setCommandOpen(true); setCommandQuery(""); }} className="workspace-search-trigger" title="Search workspace (Ctrl+K)">
          <Search size={15} />
          <span className="hidden lg:inline">Search workspace</span>
          <kbd className="ml-auto hidden rounded-md border border-white/10 px-1.5 py-0.5 text-[8px] text-white/35 lg:inline">⌘ K</kbd>
        </button>

        <div className="workspace-nav-scroll scrollbar-thin mt-5">
          {renderNavigation()}
          <section className="workspace-group mt-5">
            <p className="workspace-group-label mb-2 px-3 text-[9px] font-semibold uppercase tracking-[.18em]">Create</p>
            <nav className="grid gap-1" aria-label="Create">
              <Link href="/app/chat?studio=image" title="Image creator" className="workspace-rail-link"><Sparkles size={17} /><span className="workspace-rail-link__label truncate">Image creator</span></Link>
              <Link href="/app/chat?mode=developer" title="Developer workspace" className="workspace-rail-link"><Activity size={17} /><span className="workspace-rail-link__label truncate">Developer</span></Link>
            </nav>
          </section>
        </div>

        <div className="workspace-account">
          {profileOpen && (
            <div className="workspace-account-menu">
              <div className="mb-2 border-b border-white/[.08] px-3 py-2">
                <p className="truncate text-[11px] font-medium text-white/85">{account?.name ?? "Guest session"}</p>
                <p className="mt-1 truncate text-[9px] text-white/40">{account?.email ?? "Temporary workspace"}</p>
              </div>
              <Link href="/settings" onClick={() => setProfileOpen(false)} className="workspace-account-action"><Settings2 size={14} />Settings and privacy</Link>
              {isAdmin && <Link href="/admin" onClick={() => setProfileOpen(false)} className="workspace-account-action"><Activity size={14} />Admin</Link>}
              {!account && <button type="button" onClick={() => void signIn("google", { callbackUrl: "/app" })} className="workspace-account-action"><LogIn size={14} />Continue with Google</button>}
              <button type="button" onClick={() => void signOut()} className="workspace-account-action workspace-account-action--muted"><LogOut size={14} />{account ? "Sign out" : "End guest session"}</button>
              {signOutError && <p role="alert" className="px-3 py-2 text-[10px] text-rose-200">{signOutError}</p>}
            </div>
          )}
          <button type="button" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen} className="workspace-account-trigger" title={account?.name ?? "Guest session"}>
            {avatar}
            <span className="hidden min-w-0 flex-1 text-left lg:block"><span className="block truncate text-[10px] font-medium">{account?.name ?? "Guest session"}</span><span className="mt-1 block truncate text-[9px] text-white/35">{account ? account.email : "Sign in to save chats"}</span></span>
            <span className="hidden text-white/30 lg:block"><Settings2 size={14} /></span>
          </button>
        </div>
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.button type="button" aria-label="Close navigation" className="workspace-drawer-backdrop md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside className="workspace-mobile-drawer md:hidden" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 330, damping: 32 }}>
              <div className="flex items-center justify-between border-b border-white/[.08] pb-4">
                <Link href="/app" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-xl border border-orange-100/15 bg-orange-100/[.07] text-orange-100"><Sparkles size={16} /></span><span className="text-[12px] font-semibold tracking-[.15em]">OMNIA AI</span></Link>
                <button type="button" onClick={() => setMobileOpen(false)} className="workspace-icon-button" aria-label="Close navigation"><X size={17} /></button>
              </div>
              <Link href="/app/chat" onClick={() => setMobileOpen(false)} className="workspace-new-chat mt-4"><Plus size={16} />New conversation</Link>
              <button type="button" onClick={() => { setMobileOpen(false); setCommandOpen(true); setCommandQuery(""); }} className="workspace-search-trigger mt-2"><Search size={15} />Search workspace</button>
              <div className="workspace-nav-scroll scrollbar-thin mt-4">{renderNavigation()}</div>
              <div className="mt-4 border-t border-white/[.08] pt-3">
                <Link href="/settings" onClick={() => setMobileOpen(false)} className="workspace-rail-link"><Settings2 size={17} />Settings and privacy</Link>
                {isAdmin && <Link href="/admin" onClick={() => setMobileOpen(false)} className="workspace-rail-link"><Activity size={17} />Admin</Link>}
                {!account && <button type="button" onClick={() => void signIn("google", { callbackUrl: "/app" })} className="workspace-rail-link w-full"><LogIn size={17} />Continue with Google</button>}
                <button type="button" onClick={() => void signOut()} className="workspace-rail-link w-full text-white/45"><LogOut size={17} />{account ? "Sign out" : "End guest session"}</button>
                {signOutError && <p role="alert" className="px-3 py-2 text-[10px] text-rose-200">{signOutError}</p>}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <nav aria-label="Primary navigation" className="workspace-mobile-nav md:hidden">
        {mobileNavigation.map(({ href, label, icon: Icon }) => {
          const active = label === "Chat" ? pathname === "/app/chat" : isActive({ href, label, icon: Icon });
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => setMobileOpen(false)} className={`workspace-mobile-nav__item ${active ? "workspace-mobile-nav__item--active" : ""}`}>
              <span className="workspace-mobile-nav__icon"><Icon size={17} strokeWidth={active ? 2.1 : 1.7} /></span>
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <AnimatePresence>
        {commandOpen && (
          <motion.div className="workspace-command-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setCommandOpen(false); }}>
            <motion.div role="dialog" aria-modal="true" aria-label="Search workspace" className="workspace-command-dialog" initial={{ opacity: 0, y: -8, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}>
              <label className="workspace-command-input">
                <Command size={15} className="shrink-0 text-orange-100/70" />
                <input ref={commandInput} value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && matchingCommands[0]) navigateTo(matchingCommands[0].href); }} placeholder="Search workspace..." className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/35" />
                <kbd className="rounded-md border border-white/10 px-1.5 py-1 text-[9px] text-white/35">ESC</kbd>
              </label>
              <div className="max-h-[min(55vh,420px)] overflow-y-auto p-2">
                <p className="px-2 pb-1 pt-2 text-[9px] font-medium uppercase tracking-[.16em] text-white/35">Pages and actions</p>
                {matchingCommands.length ? matchingCommands.map(({ href, label, icon: Icon }) => (
                  <button key={href} type="button" onClick={() => navigateTo(href)} className="workspace-command-result"><Icon size={15} className="text-orange-100/75" />{label}<ArrowRight size={12} className="ml-auto text-white/30" /></button>
                )) : <p className="px-3 py-6 text-center text-xs text-white/40">No matching pages or actions.</p>}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
