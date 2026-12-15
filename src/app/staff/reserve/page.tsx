"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import AppShell from "@/components/AppShell";
import StaffBottomNav from "@/components/StaffBottomNav";
import ReservationManager from "@/components/reservation/ReservationManager";

export default function StaffReservePage() {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied">("checking");
  const [accessError, setAccessError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/staff/reserve/access", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const result: { allowed?: boolean; error?: string } = await response.json();
        if (controller.signal.aborted) return;
        setAccess(response.ok && result.allowed === true ? "allowed" : "denied");
        if (!response.ok) setAccessError(result.error || "Unable to verify your account permissions.");
      } catch {
        if (controller.signal.aborted) return;
        setAccessError("Could not verify access. Please refresh and try again.");
        setAccess("denied");
      }
    })();
    return () => controller.abort();
  }, []);

  return (
    <div className="staff-reserve-skin min-h-screen bg-[#687866] font-[Raleway,Arial,sans-serif]">
      <AppShell pageBackground="#687866">
        {access === "checking" ? (
          <div className="mx-auto max-w-md px-5 py-16 text-center text-sm font-semibold text-white">
            Checking manager access…
          </div>
        ) : access === "denied" ? (
          <section className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-16 text-center text-white">
            <ShieldAlert size={32} />
            <h1 className="text-xl font-black">Manager access required</h1>
            <p className="text-sm text-white/80">Reservations are available to managers and authorized administrators.</p>
            {accessError ? <p className="text-xs text-white/80" role="alert">{accessError}</p> : null}
            <Link href="/staff" className="rounded-full bg-[#ffdb57] px-6 py-3 text-sm font-black text-[#27342b]">Return to Staff</Link>
          </section>
        ) : (
          <div className="pb-[110px]">
            <ReservationManager embeddedInStaff />
          </div>
        )}
        <StaffBottomNav active="reserve" reserveHref="/staff/reserve" />
      </AppShell>
      <style jsx global>{`
        /* Staff-only skin: preserve the shared staff logo/profile header and bottom navigation. */
        .staff-reserve-skin > main > div > main { background: transparent !important; min-height: 0; }
        .staff-reserve-skin > main > div > main > div.pointer-events-none.fixed { display: none; }
        .staff-reserve-skin > main > div > main > div.relative { min-height: 0; padding-top: 0; padding-bottom: 1rem; }
        .staff-reserve-skin > main > div > main > div.relative > div.mb-4.bg-transparent { display: none; }
        .staff-reserve-skin > main > div > main > div.relative > section.mb-4 { border-radius: 24px; padding: 12px; background: #f7f4ec; }
        .staff-reserve-skin > main > div > main > div.relative > section[aria-label="Mobile reservation manager"] { padding: 0; background: transparent; }
        .staff-reserve-skin > main > div > main > div.relative > section[aria-label="Mobile reservation manager"] > div { border-color: rgba(255,255,255,.25); }
        .staff-reserve-skin > main > div > main > div.relative > footer { display: none !important; }
        @media (min-width: 640px) {
          .staff-reserve-skin > main > div > main > div.relative > div.mb-4.bg-transparent { display: block; }
          .staff-reserve-skin > main > div > main > div.relative > section.mb-4 { background: transparent; padding: 0; }
        }
      `}</style>
    </div>
  );
}
