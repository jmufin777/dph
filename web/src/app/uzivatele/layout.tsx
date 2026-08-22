import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/access";

export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAuthContext();
  if (!ctx?.isAdmin) redirect("/");
  return children;
}
