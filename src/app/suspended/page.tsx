import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { SuspendedAccount } from "@/components/suspended-account";

export default async function SuspendedPage() {
  const session = await auth();
  if (!session?.user?.suspended) redirect("/login");
  return <SuspendedAccount />;
}
