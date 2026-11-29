"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";

type AppShellProps = {
  children: React.ReactNode;
  title?: string;
  role?: string;
  roleLabel?: string;
  logoSrc?: string;
  logoAlt?: string;
  headerBackground?: string;
  pageBackground?: string;
};

export function AppShell({
  children,
  logoSrc = "/pros-logo-white.png",
  logoAlt = "PRO's Logo",
  pageBackground = "#ffffff",
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isChristmasDashboard = pathname?.startsWith("/dashboard-preview/christmas") ?? false;

  function handleProfileClick() {
    router.push("/profile");
  }

  function handleLogoClick() {
    if (pathname?.startsWith("/staff")) {
      router.push("/staff");
      return;
    }

    if (pathname?.startsWith("/dashboard")) {
      router.push("/dashboard");
      return;
    }

    router.push("/");
  }

  return (
    <main
      className="min-h-screen"
      style={{
        background: pageBackground,
      }}
    >
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <header
          className="relative z-20 flex items-center justify-between border border-white/15 px-5 py-2.5 backdrop-blur-xl"
          style={{
            borderRadius: 18,
            background:
              "linear-gradient(145deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06))",
          }}
        >
          <button
            type="button"
            onClick={handleLogoClick}
            aria-label="Go back"
            className="shrink-0"
          >
            <Image
              src={isChristmasDashboard ? "/pros-logo-white.png" : logoSrc}
              alt={logoAlt}
              width={110}
              height={46}
              priority
              className={isChristmasDashboard ? "h-[46px] w-auto max-w-[132px] object-contain" : "h-auto w-[52px] object-contain"}
            />
          </button>

          <button
            type="button"
            onClick={handleProfileClick}
            aria-label="Open profile"
            className="relative flex h-11 w-11 shrink-0 items-center justify-center bg-transparent"
          >
            <Image
              src={isChristmasDashboard ? "/christmas/profile-icon-christmas.png" : "/profile-icon.png"}
              alt="Profile"
              width={32}
              height={32}
              className={isChristmasDashboard ? "h-[36px] w-[36px] object-contain" : "h-[32px] w-[32px] rounded-full object-cover"}
            />
          </button>
        </header>
      </div>

      {children}
    </main>
  );
}

export default AppShell;
