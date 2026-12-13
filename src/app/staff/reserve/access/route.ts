import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MANAGER_ROLES = new Set(["manager", "admin", "master-admin"]);

function normalizedRole(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
}

function reply(allowed: boolean, error?: string, status = allowed ? 200 : 403) {
  return NextResponse.json(
    { allowed, ...(error ? { error } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return reply(false, "Please sign in.", 401);

    // The authenticated query works even when no service-role key is configured.
    // It is preferred for the signed-in user's own profile.
    let { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", auth.user.id)
      .maybeSingle();

    // Some deployments restrict direct reads of profiles. Use the service-role
    // client only server-side if present; never trust browser-supplied role claims.
    if (profileError || !profile) {
      try {
        const admin = createAdminClient();
        const result = await admin
          .from("profiles")
          .select("role")
          .eq("id", auth.user.id)
          .maybeSingle();
        if (!result.error && result.data) {
          profile = result.data;
          profileError = null;
        }
      } catch (error) {
        console.error("Staff Reserve admin role lookup unavailable", error);
      }
    }

    if (profileError) {
      console.error("Staff Reserve profile lookup failed", profileError.message);
      return reply(false, "Could not read your profile role. Check Supabase profile permissions.", 500);
    }
    if (!profile) return reply(false, "No profile found for the signed-in account.", 403);

    const role = normalizedRole(profile.role);
    if (!MANAGER_ROLES.has(role)) {
      // A staff account may have a different role from the Manager filter label
      // shown in Admin. Do not silently grant permission based on that label.
      return reply(false, `Your account role is '${role || "unset"}', not manager or admin.`, 403);
    }
    return reply(true);
  } catch (error) {
    console.error("Staff Reserve permission check failed", error);
    return reply(false, "Unable to verify account permissions. Check server logs and configuration.", 500);
  }
}
