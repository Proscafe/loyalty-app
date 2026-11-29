
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileError || !profile?.role) {
    throw new Error("Unable to verify account role.");
  }

  const role = profile.role.trim().toLowerCase();

  if (role === "master_admin" || role === "admin") {
    redirect("/admin");
  }

  if (
    role === "staff" ||
    role === "supervisor" ||
    role === "manager"
  ) {
    redirect("/staff");
  }

  if (role === "client" || role === "customer") {
    redirect("/dashboard-preview/christmas");
  }

  throw new Error("Unrecognized account role.");
}
