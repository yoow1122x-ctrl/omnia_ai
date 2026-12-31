import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admin-policy";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/events", label: "Activity & errors" },
];

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  if (session?.user?.deleted) redirect("/account-deleted");
  if (session?.user?.suspended) redirect("/suspended");
  if (!session?.user?.id) redirect("/login");
  if (!isAdminEmail(session.user.email)) redirect("/app");

  return (
    <div className="mx-auto grid max-w-7xl gap-6">
      <header className="zyricon-hero relative overflow-hidden rounded-3xl border border-violet-200/10 p-6 sm:p-8">
        <p className="text-[10px] font-medium uppercase tracking-[.2em] text-violet-100/55">OMNIA AI · ADMINISTRATION</p>
        <h1 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">Super Admin</h1>
        <p className="mt-2 text-xs leading-5 text-white/50">Authorized support and service operations. Private content access is audit-logged.</p>
      </header>
      <nav aria-label="Admin navigation" className="flex flex-wrap gap-2">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className="rounded-xl border border-white/[.08] bg-white/[.025] px-4 py-2.5 text-xs text-white/65 transition hover:border-violet-200/20 hover:bg-violet-200/[.06] hover:text-white">
            {link.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
