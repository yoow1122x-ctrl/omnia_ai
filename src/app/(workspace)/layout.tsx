import { WorkspaceNav } from "@/components/workspace-nav";
import { ThemeProvider } from "@/components/theme-provider";
import { auth } from "@/auth";
import { redirect } from "next/navigation";

export default async function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  if (session?.user?.deleted) redirect("/account-deleted");
  if (session?.user?.suspended) redirect("/suspended");
  return <ThemeProvider initialTheme="dark"><main className="ambient workspace-shell flex min-h-screen"><WorkspaceNav /><div className="workspace-content min-w-0 flex-1 px-4 pb-28 pt-[72px] sm:px-7 md:px-7 md:pb-8 md:pt-8 xl:px-10">{children}</div></main></ThemeProvider>;
}