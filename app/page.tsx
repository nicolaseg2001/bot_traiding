import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Panel from "@/components/Panel";
import { COOKIE, sesionValida } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!sesionValida((await cookies()).get(COOKIE)?.value)) redirect("/login");
  return <Panel />;
}
