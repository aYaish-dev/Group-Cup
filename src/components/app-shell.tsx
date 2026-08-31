"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { MaterialIcon } from "@/components/material-icon";

type ActiveItem = "home" | "tournaments" | "tournament" | "rankings" | "standings" | "admin" | "profile";

type AppShellProps = {
  children: ReactNode;
  active: ActiveItem;
  arabic?: boolean;
};

type SessionProfile = {
  user_id: string;
  display_name: string;
  email: string | null;
  role: "OWNER" | "ADMIN" | "PLAYER";
};

const navigation = [
  { key: "home", href: "/", icon: "dashboard", en: "Home", ar: "الرئيسية" },
  { key: "tournaments", href: "/tournaments", icon: "emoji_events", en: "Tournaments", ar: "البطولات" },
  { key: "rankings", href: "/season/standings", icon: "leaderboard", en: "Rankings", ar: "التصنيفات" },
  { key: "admin", href: "/admin/dashboard", icon: "admin_panel_settings", en: "Admin Suite", ar: "لوحة المشرف" },
] as const;

export function AppShell({ children, active, arabic = false }: AppShellProps) {
  const router = useRouter();
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);

  useEffect(() => {
    let isMounted = true;
    fetch("/api/auth/session")
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data?.authenticated && data?.profile ? (data.profile as SessionProfile) : null;
      })
      .then((p) => {
        if (isMounted) setProfile(p);
      })
      .catch(() => {
        // Not authenticated
      })
      .finally(() => {
        if (isMounted) setLoadingSession(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSignOut() {
    await fetch("/api/auth/sign-out", { method: "POST" }).catch(() => {});
    setProfile(null);
    router.push("/login");
  }

  const roleIcon = profile?.role === "OWNER" ? "shield" : profile?.role === "ADMIN" ? "admin_panel_settings" : "sports_esports";
  const roleColor = profile?.role === "OWNER" ? "text-primary border-primary/40 bg-primary/10" : profile?.role === "ADMIN" ? "text-secondary border-secondary/40 bg-secondary/10" : "text-emerald-300 border-emerald-400/40 bg-emerald-400/10";

  return (
    <div className="min-h-svh bg-background text-text-high" dir={arabic ? "rtl" : "ltr"} lang={arabic ? "ar" : "en"}>
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[100] -translate-y-20 rounded-lg bg-primary-container px-4 py-2 font-semibold text-on-primary transition-transform focus:translate-y-0"
      >
        {arabic ? "انتقل إلى المحتوى" : "Skip to content"}
      </a>

      {/* Top Header */}
      <header className="safe-top fixed inset-x-0 top-0 z-50 border-b border-outline-variant/20 bg-surface/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex min-h-11 items-center gap-2 text-2xl font-bold uppercase tracking-[-0.05em] text-primary">
              <MaterialIcon name="emoji_events" className="text-[28px]" />
              <span>{arabic ? "كأس المجموعة" : "Group Cup"}</span>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden md:flex items-center gap-1">
              {navigation.map((item) => {
                const isActive =
                  item.key === active ||
                  (item.key === "tournaments" && active === "tournament") ||
                  (item.key === "rankings" && active === "standings");
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                      isActive ? "bg-primary/15 text-primary" : "text-text-medium hover:bg-surface-high hover:text-text-high"
                    }`}
                  >
                    <MaterialIcon name={item.icon} className="text-[18px]" />
                    <span>{item.en}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {profile ? (
              <div className="flex items-center gap-2">
                <div className={`hidden sm:flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${roleColor}`}>
                  <MaterialIcon name={roleIcon} className="text-[16px]" />
                  <span>{profile.display_name}</span>
                  <span className="opacity-70 text-[10px]">({profile.role})</span>
                </div>

                <Link
                  href="/login"
                  title="Switch Role or Account"
                  className="flex min-h-9 items-center gap-1 rounded-lg border border-outline-variant/30 bg-surface-low px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-text-medium hover:text-text-high hover:bg-surface-high"
                >
                  <MaterialIcon name="swap_horiz" className="text-[16px]" />
                  <span className="hidden sm:inline">Switch</span>
                </Link>

                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign Out"
                  className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-red-400/30 bg-red-400/10 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-400/20"
                >
                  <MaterialIcon name="logout" className="text-[16px]" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : !loadingSession ? (
              <Link
                href="/login"
                className="flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20"
              >
                <MaterialIcon name="login" className="text-[16px]" />
                <span>Sign In / Roles</span>
              </Link>
            ) : null}

            <Link
              href="/profile"
              aria-label={arabic ? "الملف الشخصي" : "My Profile"}
              className="relative grid h-10 w-10 place-items-center rounded-full border border-outline-variant/40 bg-surface-container hover:border-primary transition-colors"
            >
              <MaterialIcon name="person" className="text-[22px] text-text-high" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-svh pt-[calc(4rem+env(safe-area-inset-top,0px))] pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={arabic ? "التنقل الرئيسي" : "Primary navigation"}
        className="md:hidden safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-outline-variant/25 bg-surface-low/90 backdrop-blur-xl"
      >
        <div className="mx-auto flex h-16 w-full max-w-xl items-stretch justify-around px-1">
          {navigation.map((item) => {
            const isActive =
              item.key === active ||
              (item.key === "tournaments" && active === "tournament") ||
              (item.key === "rankings" && active === "standings");
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-11 w-1/4 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wide transition-colors ${
                  isActive ? "text-primary font-extrabold" : "text-text-medium hover:text-text-high"
                }`}
              >
                <MaterialIcon name={item.icon} className="text-[22px]" filled={isActive} />
                <span>{arabic ? item.ar : item.en}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
