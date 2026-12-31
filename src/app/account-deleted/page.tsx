import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { DeletedAccount } from "@/components/deleted-account";

export default async function DeletedAccountPage() {
  const session = await auth();
  if (!session?.user?.deleted) redirect("/login");
  return (
    <DeletedAccount />
  );
}
