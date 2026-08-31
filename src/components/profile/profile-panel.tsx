"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

type BadgeItem = {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
};

type TournamentHistoryItem = {
  tournament_id: string;
  tournament_name: string;
  season_name: string;
  played_at: string;
  rank: number | null;
  total_players: number | null;
  final_score: number | null;
  raw_score: number | null;
  manual_adjustment: number | null;
  correct_count: number | null;
  question_count: number;
  status: string;
  results_released: boolean;
};

type ProfileData = {
  profile: {
    user_id: string;
    display_name: string;
    email: string | null;
    role: string;
    created_at: string;
  };
  career_stats: {
    global_rank: number;
    total_points: number;
    tournaments_played: number;
    tournaments_won: number;
    podium_finishes: number;
    win_rate: number;
    accuracy_percentage: number;
    best_score: number;
    average_response_ms: number;
  };
  badges: BadgeItem[];
  tournament_history: TournamentHistoryItem[];
};

export function ProfilePanel({ userId }: { userId?: string }) {
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const url = userId ? `/api/profile/${encodeURIComponent(userId)}` : "/api/profile";
    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Could not load profile" }));
          throw new Error(err.error || "Could not load profile");
        }
        return res.json() as Promise<{ profile: ProfileData }>;
      })
      .then((payload) => {
        if (active && payload.profile && payload.profile.profile) {
          setData(payload.profile);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message || "Failed to load profile. Please sign in.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-widest text-text-medium">
            Loading player profile...
          </span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl border border-outline-variant/30 bg-surface-high text-primary">
          <MaterialIcon name="account_circle" className="text-[36px]" />
        </div>
        <h2 className="text-2xl font-bold text-text-high">Profile Not Found</h2>
        <p className="max-w-md text-sm text-text-medium">
          {error || "The requested profile could not be found or you need to sign in to access this page."}
        </p>
        <div className="mt-4 flex gap-3">
          <Link
            href="/"
            className="rounded-xl bg-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-background transition-opacity hover:opacity-90"
          >
            Return Home
          </Link>
          <Link
            href="/login"
            className="rounded-xl border border-outline-variant/30 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-text-high hover:bg-white/5"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  const { profile, career_stats, badges, tournament_history } = data;

  // Determine player tier title
  const getTierTitle = (stats: ProfileData["career_stats"]) => {
    if (stats.tournaments_won >= 3 || stats.total_points >= 10000) return "المستوى: الأسطوري (Legendary)";
    if (stats.tournaments_won >= 1 || stats.total_points >= 5000) return "المستوى: البطل (Champion)";
    if (stats.podium_finishes >= 1 || stats.total_points >= 2000) return "المستوى: النخبة (Elite)";
    if (stats.tournaments_played >= 1) return "المستوى: المنافس (Challenger)";
    return "المستوى: البداية (Novice)";
  };

  // Convert response time in ms to seconds format
  const formatSpeed = (ms: number) => {
    if (!ms || ms <= 0) return "—";
    return `${(ms / 1000).toFixed(1)}s`;
  };

  // Compute points for recent performance graph
  const recentTournaments = tournament_history.slice(0, 5).reverse();
  const graphPoints = recentTournaments.length > 0
    ? recentTournaments.map((t) => Math.min(Math.max((t.final_score ?? 0) / 30, 15), 90))
    : [30, 45, 40, 70, 85];

  return (
    <div className="relative min-h-screen bg-background text-on-surface font-body overflow-x-hidden pb-16">
      {/* Ambient Glow Background */}
      <div className="pointer-events-none absolute inset-0 z-0 opacity-40">
        <div className="absolute left-[-10%] top-[-10%] h-[50%] w-[50%] rounded-full bg-primary/20 blur-[120px]" />
        <div className="absolute bottom-[-20%] right-[-10%] h-[60%] w-[60%] rounded-full bg-tertiary/10 blur-[150px]" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-4 sm:py-6">
        {/* Hero Section */}
        <section className="relative -mx-4 -mt-6 mb-2 overflow-hidden sm:rounded-b-3xl">
          {/* Large Hero Image with Gradient Overlay */}
          <div className="relative h-[420px] w-full sm:h-[480px]">
            {/* Background Profile Hero Avatar */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuCy1g4SP-2l4mY5KtDFrE9-4Zin80_yU0sgDBlnPCRb54ZuvZlXxliyEaK0ufA5t6T5ByhiJYk2ZMHrRYQ5pZCQ9muoZVXaJMrBb0xFTnLdS7nAk4Btjhiwn2zxn2msoYMGofgOcW_iuSN_R83nTUnelbWolZDBF5t9kLQgpA_R9AE46Ck17Sozke3V0KWEN6iTcXaLYtTVCfdOG3ueggOxE0MSvuWGu5HSwfn3iFhdModQwuWxTCqyGTlqS4cQsD95"
              alt={profile.display_name}
              className="h-full w-full object-cover object-top"
            />
            {/* Gradients */}
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-primary/10 mix-blend-overlay" />
          </div>

          {/* Floating Gold Rank Badge */}
          <div className="absolute top-6 right-6 z-20 flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/25 bg-gradient-to-br from-[#FFD700] to-[#B8860B] shadow-[0_0_20px_rgba(255,215,0,0.45)]">
            <span className="text-xl font-extrabold text-slate-950 drop-shadow-md">
              #{career_stats.global_rank}
            </span>
          </div>

          {/* Player Identity Information */}
          <div className="absolute bottom-0 z-20 flex w-full flex-col items-center space-y-3 px-4 pb-8 text-center">
            <h1 className="font-headline text-4xl font-extrabold tracking-tight text-on-surface drop-shadow-lg sm:text-5xl">
              {profile.display_name}
            </h1>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {/* Level / Tier Badge */}
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-surface-container/80 px-4 py-1.5 backdrop-blur-md shadow-sm">
                <span className="material-symbols-outlined text-sm text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>
                  workspace_premium
                </span>
                <span className="text-xs sm:text-sm font-semibold text-primary">
                  {getTierTitle(career_stats)}
                </span>
              </div>

              {/* Group / Role Badge */}
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface-container-high/80 px-4 py-1.5 backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                  {profile.role} • Group Cup
                </span>
              </div>
            </div>

            {profile.email ? (
              <p className="text-xs text-on-surface-variant/80">{profile.email}</p>
            ) : null}
          </div>
        </section>

        {/* Stats Grid (4 Cards) */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4">
          {/* Stat Card 1: Win Rate */}
          <div className="group relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-primary/15 bg-surface-container/60 p-4 backdrop-blur-xl transition-all hover:bg-surface-container/90 hover:border-primary/30">
            <div className="absolute -right-4 -top-4 h-16 w-16 rounded-full bg-primary/5 blur-xl transition-colors group-hover:bg-primary/15" />
            <div className="z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">نسبة الفوز (Win Rate)</span>
              <MaterialIcon name="emoji_events" className="text-lg text-primary/80" />
            </div>
            <div className="z-10 flex items-baseline gap-1">
              <span className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface">
                {career_stats.win_rate}
              </span>
              <span className="text-sm font-bold text-primary">%</span>
            </div>
          </div>

          {/* Stat Card 2: Total Points */}
          <div className="group relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-primary/15 bg-surface-container/60 p-4 backdrop-blur-xl transition-all hover:bg-surface-container/90 hover:border-primary/30">
            <div className="absolute -right-4 -top-4 h-16 w-16 rounded-full bg-tertiary/5 blur-xl transition-colors group-hover:bg-tertiary/15" />
            <div className="z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">مجموع النقاط (Points)</span>
              <MaterialIcon name="military_tech" className="text-lg text-tertiary/80" />
            </div>
            <div className="z-10 flex items-baseline gap-1">
              <span className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface">
                {career_stats.total_points.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Stat Card 3: Accuracy */}
          <div className="group relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-primary/15 bg-surface-container/60 p-4 backdrop-blur-xl transition-all hover:bg-surface-container/90 hover:border-primary/30">
            <div className="absolute -right-4 -top-4 h-16 w-16 rounded-full bg-primary/5 blur-xl transition-colors group-hover:bg-primary/15" />
            <div className="z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">الدقة (Accuracy)</span>
              <MaterialIcon name="gps_fixed" className="text-lg text-primary/80" />
            </div>
            <div className="z-10 flex items-baseline gap-1">
              <span className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface">
                {career_stats.accuracy_percentage}
              </span>
              <span className="text-sm font-bold text-primary">%</span>
            </div>
          </div>

          {/* Stat Card 4: Avg Speed / Best Time */}
          <div className="group relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-primary/15 bg-surface-container/60 p-4 backdrop-blur-xl transition-all hover:bg-surface-container/90 hover:border-primary/30">
            <div className="absolute -right-4 -top-4 h-16 w-16 rounded-full bg-secondary/5 blur-xl transition-colors group-hover:bg-secondary/15" />
            <div className="z-10 flex items-center justify-between">
              <span className="text-xs font-medium text-on-surface-variant">السرعة (Avg Speed)</span>
              <MaterialIcon name="speed" className="text-lg text-secondary/80" />
            </div>
            <div className="z-10 flex items-baseline gap-1">
              <span className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface">
                {formatSpeed(career_stats.average_response_ms)}
              </span>
            </div>
          </div>
        </section>

        {/* Performance Graph Card */}
        <section className="relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-primary/15 bg-surface-container/60 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
              <MaterialIcon name="trending_up" className="text-lg text-primary/80" />
              الأداء الأخير (Recent Performance)
            </h3>
            <span className="text-xs text-on-surface-variant">
              {recentTournaments.length > 0 ? `آخر ${recentTournaments.length} بطولات` : "آخر 5 بطولات"}
            </span>
          </div>

          <div className="relative mt-2 flex h-32 w-full items-end justify-between px-2 pb-2">
            {/* Background Grid Lines */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between opacity-10">
              <div className="h-0 w-full border-b border-primary" />
              <div className="h-0 w-full border-b border-primary" />
              <div className="h-0 w-full border-b border-primary" />
              <div className="h-0 w-full border-b border-primary" />
            </div>

            {/* Glowing SVG Curve */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
              <defs>
                <linearGradient id="chartGrad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.0" />
                </linearGradient>
                <filter id="glow">
                  <feGaussianBlur result="coloredBlur" stdDeviation="2" />
                  <feMerge>
                    <feMergeNode in="coloredBlur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <path d="M 0,100 L 0,60 C 20,60 30,30 50,40 C 70,50 80,20 100,10 L 100,100 Z" fill="url(#chartGrad)" />
              <path
                d="M 0,60 C 20,60 30,30 50,40 C 70,50 80,20 100,10"
                fill="none"
                filter="url(#glow)"
                stroke="#7dd3fc"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
              />
            </svg>

            {/* Interactive Data Points */}
            {graphPoints.map((pct, idx) => (
              <div
                key={idx}
                style={{ marginBottom: `${pct}%` }}
                className={`relative z-10 rounded-full bg-primary shadow-[0_0_8px_#7dd3fc] ${
                  idx === graphPoints.length - 1
                    ? "h-3.5 w-3.5 border-2 border-background shadow-[0_0_14px_#7dd3fc] -translate-y-1"
                    : "h-2 w-2"
                }`}
              />
            ))}
          </div>
        </section>

        {/* Achievement Badges Gallery */}
        <section className="flex flex-col gap-4 rounded-2xl border border-primary/15 bg-surface-container/60 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
              <MaterialIcon name="workspace_premium" className="text-lg text-tertiary/80" />
              الإنجازات والجوائز (Achievements & Badges)
            </h3>
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {badges.filter((b) => b.unlocked).length} / {badges.length} Unlocked
            </span>
          </div>

          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-none snap-x">
            {badges.map((badge) => {
              if (badge.unlocked) {
                return (
                  <div
                    key={badge.id}
                    title={badge.description}
                    className="flex min-w-[78px] shrink-0 snap-center flex-col items-center gap-2 cursor-pointer transition-transform hover:scale-105"
                  >
                    <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-primary/30 bg-surface-container-high/80 shadow-[0_0_15px_rgba(125,211,252,0.25)]">
                      <div className="absolute inset-0 rounded-full bg-primary/10 animate-pulse pointer-events-none" />
                      <span
                        className="material-symbols-outlined text-3xl text-primary drop-shadow-[0_0_8px_rgba(125,211,252,0.4)]"
                        style={{ fontVariationSettings: "'FILL' 1" }}
                      >
                        {badge.icon || "emoji_events"}
                      </span>
                    </div>
                    <span className="text-center text-[11px] font-semibold text-on-surface leading-tight line-clamp-1">
                      {badge.name}
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={badge.id}
                  title={`Locked: ${badge.description}`}
                  className="flex min-w-[78px] shrink-0 snap-center flex-col items-center gap-2 opacity-40 grayscale transition-opacity hover:opacity-60"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-white/20 bg-surface-container-highest/40">
                    <MaterialIcon name="lock" className="text-2xl text-on-surface-variant" />
                  </div>
                  <span className="text-center text-[11px] font-medium text-on-surface-variant leading-tight line-clamp-1">
                    {badge.name}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Tournament History Ledger */}
        {tournament_history.length > 0 ? (
          <section className="flex flex-col gap-3 rounded-2xl border border-primary/15 bg-surface-container/60 p-5 backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-on-surface">
                <MaterialIcon name="history" className="text-lg text-primary/80" />
                سجل البطولات (Match History)
              </h3>
              <span className="text-xs text-on-surface-variant">
                {tournament_history.length} Tournament{tournament_history.length > 1 ? "s" : ""}
              </span>
            </div>

            <div className="divide-y divide-white/5">
              {tournament_history.slice(0, 5).map((match, idx) => (
                <div key={idx} className="flex items-center justify-between py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-on-surface">{match.tournament_name}</p>
                    <p className="text-xs text-on-surface-variant">{match.season_name}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold text-primary">
                      {match.results_released ? `${match.final_score ?? 0} pts` : "Pending"}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {match.results_released && match.rank ? `Rank #${match.rank}` : match.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Glowing Action CTA Button */}
        <div className="pt-2 pb-8">
          <Link
            href="/tournaments"
            className="group relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-primary/40 bg-primary/15 p-4 shadow-[0_0_20px_rgba(125,211,252,0.1)] transition-all hover:border-primary/70 hover:bg-primary/25 hover:shadow-[0_0_30px_rgba(125,211,252,0.25)] active:scale-[0.98]"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/15 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-in-out pointer-events-none" />
            <div className="relative z-10 flex items-center justify-center gap-3">
              <span className="text-lg font-bold text-primary">انضم للبطولة القادمة (Join Next Tournament)</span>
              <span className="material-symbols-outlined text-primary text-2xl" style={{ fontVariationSettings: "'FILL' 1" }}>
                swords
              </span>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
