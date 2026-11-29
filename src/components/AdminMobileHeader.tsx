"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect } from "react";
import Link from "next/link";
import type { Profile } from "@/types";

type AdminMobileHeaderProps = {
  profile?: Pick<Profile, "full_name" | "email"> | null;
  title?: string;
  homeHref?: string;
  profileHref?: string;
  logoSrc?: string;
  className?: string;
};

function shortName(name?: string | null) {
  return (name || "Admin").trim().split(/\s+/)[0] || "Admin";
}

export function AdminMobileHeader({
  profile,
  title = "Pro's Cafe",
  homeHref = "/admin",
  profileHref = "/profile",
  logoSrc = "/pros-logo-white.png",
  className = "",
}: AdminMobileHeaderProps) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  const profileLabel = shortName(profile?.full_name || profile?.email || "Admin");

  return (
    <header
      className={`mb-5 flex h-[70px] items-center justify-between rounded-[18px] bg-white/10 px-5 shadow-[0_18px_46px_rgba(35,48,39,0.12)] backdrop-blur-2xl lg:hidden ${className}`}
    >
      <Link
        href={homeHref}
        className="flex items-center"
        aria-label="Go to admin overview"
      >
        <img
          src={logoSrc}
          alt="Pro's Cafe"
          className="h-[46px] w-auto object-contain"
          draggable={false}
        />
      </Link>

      <Link
        href={profileHref}
        className="flex h-11 w-11 items-center justify-center text-[#ffd66b] transition hover:scale-105"
        title={profileLabel}
        aria-label="Open profile"
      >
        <img
          src="/christmas/profile-icon-christmas.png"
          alt=""
          className="h-[28px] w-[25px] object-contain"
          draggable={false}
        />
      </Link>
    </header>
  );
}

export default AdminMobileHeader;
