import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SignOutButton } from "@/components/admin/sign-out-button";
import { getAdminUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login");

  return (
    <div>
      <div className="border-b border-white/10 bg-white/[0.02]">
        <div className="container flex h-14 items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <Link href="/admin" className="font-medium">
              Administrator dashboard
            </Link>
            <span className="text-muted-foreground">·</span>
            <Link href="/admin/cohorts" className="text-muted-foreground hover:text-foreground">
              Cohorts
            </Link>
            <span className="text-muted-foreground">·</span>
            <Link href="/admin/roadmaps" className="text-muted-foreground hover:text-foreground">
              Roadmaps
            </Link>
            <span className="hidden text-muted-foreground sm:inline">· {user.email}</span>
          </div>
          <SignOutButton />
        </div>
      </div>
      {children}
    </div>
  );
}
