"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { Countdown } from "@/components/countdown";
import { MaterialIcon } from "@/components/material-icon";

const groupImage = "https://lh3.googleusercontent.com/aida-public/AB6AXuCUKoLaF_b9qRoTDSgpXuy2HV-YT9rIiwLntoxb_LXBCeq87477iR3nBuhTjEpBWY0ELCr59gllgipfhB_oZD1nPLT3hl44odbpJkWdytk9Ox5J-RMbMjZQ-YbQS7ZkhDdghChb9VhX1VN1q64MvmWILJPO2figBAXDOl4Q9fCcmWJbPmsEBaNZwtPba4HdojqnWH90gMmxb2VPqJ24-JVhzy4Nc5-RWS7YIpzB7Bf6muDrne9k7OWW64cb77hZ72KT";
const tournamentImage = "https://lh3.googleusercontent.com/aida-public/AB6AXuBXkyxiFzsNiAwvWtkUqB9Sb7HDqLNdnFcKDBynT9dks7YYPfATS2DwPu7Sa72YAoNgO8UAJ5FO_Lb220lifcWIXmyZq_JEZS36I0s3geF_IInzdJvCzHWX_-0pA-20FHmx8nyUuHJfgU9_tnwCIi37-u3-O60hyUIvm9Icz4otN_JNupaNpwDiROAqU-_XQXipb2AaiNgOVdNAYFaVjkNHNJZDguNSEBrC2sqJ4jeywdMqPg6WpHI";

type DashboardData = {
  player_profile: {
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
  } | null;
  active_tournament: {
    id: string;
    name: string;
    slug: string;
    opens_at: string;
    latest_start_at: string;
    closes_at: string;
    results_release_at: string;
    question_count: number;
    attempt_duration_seconds: number;
    results_mode: string;
    results_released: boolean;
    is_open_now: boolean;
    player_entry: {
      is_ready: boolean;
      attempt_id: string | null;
      attempt_status: string | null;
      current_slot_number: number | null;
      final_score: number | null;
    } | null;
  } | null;
  recent_events: Array<{
    tournament_id: string;
    tournament_name: string;
    season_name: string;
    closes_at: string;
    results_released: boolean;
    player_attempt: {
      rank: number | null;
      final_score: number | null;
      status: string | null;
    } | null;
  }>;
  season_leaderboard_preview: Array<{
    rank: number;
    user_id: string;
    display_name: string;
    total_points: number;
    tournaments_won: number;
    is_you: boolean;
  }>;
  server_now: string;
};

function MetricCard({ label, value, icon }: { label: string; value: string; icon: string }) {
  return (
    <div className="glass-card flex min-h-28 flex-col justify-center rounded-xl p-4">
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-widest text-text-medium">{label}</span>
        <MaterialIcon name={icon} className="text-[18px] text-primary" />
      </div>
      <span className="text-2xl font-bold tracking-tight text-text-high">{value}</span>
    </div>
  );
}

export function DynamicDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/dashboard")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<{ dashboard: DashboardData }>;
      })
      .then((payload) => {
        if (active && payload.dashboard) {
          setData(payload.dashboard);
        }
      })
      .catch(() => {
        // Handled via empty state
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Loading command center...</span>
        </div>
      </div>
    );
  }

  const playerName = data?.player_profile?.profile.display_name;
  const globalRank = data?.player_profile?.career_stats.global_rank;
  const totalPoints = data?.player_profile?.career_stats.total_points ?? 0;
  const winRate = data?.player_profile?.career_stats.win_rate ?? 0;
  const activeTournament = data?.active_tournament;
  const recentEvents = data?.recent_events ?? [];

  return (
    <div className="ambient-page relative isolate">
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-4 sm:px-8 sm:py-8">
        {/* Private Group Banner */}
        <section className="group relative h-64 overflow-hidden rounded-xl border border-outline-variant/25 bg-surface-low shadow-2xl sm:h-80 lg:h-96">
          <Image
            src={groupImage}
            alt="The Istanbul Mafia friends group"
            fill
            preload
            sizes="100vw"
            className="object-cover transition-transform duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/15 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-7">
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.22em] text-primary/75">Private group</p>
            <h1 className="text-4xl font-bold uppercase tracking-[-0.055em] text-text-high drop-shadow-md sm:text-6xl">
              The Istanbul Mafia
            </h1>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(20rem,0.7fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            {/* Welcome Back Card */}
            <section className="glass-card flex items-center justify-between gap-4 rounded-xl p-4 sm:p-5">
              {playerName ? (
                <Link href="/profile" className="flex min-w-0 items-center gap-4 group">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-2 border-primary bg-surface-high group-hover:shadow-[0_0_15px_rgba(125,211,252,0.4)] transition-shadow">
                    <MaterialIcon name="person" className="text-[32px] text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-widest text-on-surface-variant">Welcome back</p>
                    <h2 className="truncate text-2xl font-bold tracking-tight text-on-surface group-hover:text-primary transition-colors">
                      {playerName}
                    </h2>
                  </div>
                </Link>
              ) : (
                <div className="flex min-w-0 items-center gap-4">
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-2 border-outline-variant/30 bg-surface-high">
                    <MaterialIcon name="account_circle" className="text-[32px] text-text-medium" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-widest text-on-surface-variant">Welcome</p>
                    <Link href="/login" className="text-xl font-bold text-primary hover:underline">
                      Sign In to Compete
                    </Link>
                  </div>
                </div>
              )}

              <div className="text-right">
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">Global rank</p>
                {globalRank ? (
                  <Link href="/season/standings" className="text-2xl font-bold text-primary hover:underline">
                    #{globalRank}
                  </Link>
                ) : (
                  <span className="text-2xl font-bold text-text-medium">—</span>
                )}
              </div>
            </section>

            {/* Active / Featured Tournament Card */}
            {activeTournament ? (
              <section className="glass-card group overflow-hidden rounded-xl">
                <div className="relative h-44 overflow-hidden sm:h-56">
                  <Image
                    src={tournamentImage}
                    alt="Tournament Arena"
                    fill
                    sizes="(min-width: 1024px) 65vw, 100vw"
                    className="object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-[#0f172a]/40 to-transparent" />
                  <div className="absolute right-4 top-4 flex items-center gap-2 rounded-full border border-border bg-surface-highest/85 px-3 py-1.5 backdrop-blur-md">
                    <span className="soft-pulse h-2 w-2 rounded-full bg-primary" />
                    <span className="text-xs font-bold tracking-wider text-primary">
                      {activeTournament.is_open_now ? "LIVE NOW" : "UPCOMING"}
                    </span>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
                    <h2 className="text-3xl font-bold tracking-tight text-text-high">{activeTournament.name}</h2>
                    <div className="mt-1 flex items-center gap-2 text-sm text-text-medium">
                      <MaterialIcon name="schedule" className="text-[17px]" />
                      <span>
                        {activeTournament.is_open_now ? "Closes in: " : "Opens in: "}
                      </span>
                      <Countdown
                        target={activeTournament.is_open_now ? activeTournament.closes_at : activeTournament.opens_at}
                        serverNow={data?.server_now}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-5 bg-[#0f172a]/85 p-4 sm:p-5">
                  <dl className="grid grid-cols-2 gap-4">
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Format</dt>
                      <dd className="mt-1 font-bold text-on-surface">{activeTournament.question_count} Questions • Free-for-All</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Duration Limit</dt>
                      <dd className="mt-1 font-bold text-primary">{Math.round(activeTournament.attempt_duration_seconds / 60)} Minutes</dd>
                    </div>
                  </dl>
                  <Link
                    href="/tournaments"
                    className="relative flex min-h-14 cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-primary px-5 text-lg font-bold text-[#001e2b] shadow-[0_0_20px_rgba(125,211,252,0.28)] transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <span className="absolute inset-y-0 w-1/3 -translate-x-[220%] skew-x-[-20deg] bg-white/25 transition-transform duration-700 group-hover:translate-x-[360%]" />
                    ENTER TOURNAMENT LOBBY
                  </Link>
                </div>
              </section>
            ) : (
              <section className="glass-card flex flex-col items-center justify-center rounded-xl p-8 text-center sm:p-12">
                <MaterialIcon name="event_upcoming" className="text-[44px] text-primary mb-3" />
                <h3 className="text-xl font-bold text-text-high">No Tournament Live Right Now</h3>
                <p className="mt-1 text-sm text-text-medium max-w-md">
                  The admin is preparing the next tournament blueprint. Check season rankings or explore your trophies!
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    href="/season/standings"
                    className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-background uppercase tracking-wider"
                  >
                    View Season Rankings
                  </Link>
                  <Link
                    href="/profile"
                    className="rounded-lg border border-outline-variant/30 px-4 py-2.5 text-xs font-bold text-text-high uppercase tracking-wider hover:bg-white/5"
                  >
                    My Trophies & Stats
                  </Link>
                </div>
              </section>
            )}
          </div>

          {/* Performance & Events Column */}
          <aside id="performance" className="flex flex-col gap-3 scroll-mt-24">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-[0.2em] text-on-surface-variant">Performance</h2>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <Link
                href="/profile"
                className="glass-card relative col-span-1 flex min-h-48 flex-col justify-between overflow-hidden rounded-xl p-4 lg:min-h-52 hover:border-primary/40 transition-colors"
              >
                <MaterialIcon name="military_tech" className="absolute -right-5 -top-5 text-[110px] text-primary/10" filled />
                <div className="grid h-9 w-9 place-items-center rounded-full border border-border bg-surface-container">
                  <MaterialIcon name="military_tech" className="text-[20px] text-primary" />
                </div>
                <div>
                  <span className="block text-5xl font-bold leading-none tracking-tight text-text-high">
                    {globalRank ? `#${globalRank}` : "—"}
                  </span>
                  <span className="mt-2 block text-xs font-semibold uppercase tracking-wider text-text-medium">Global rank</span>
                </div>
              </Link>
              <div className="flex flex-col gap-2">
                <MetricCard label="Total pts" value={totalPoints.toLocaleString()} icon="bolt" />
                <MetricCard label="Win rate" value={`${winRate}%`} icon="show_chart" />
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-on-surface-variant">Recent events</h2>
              <Link href="/season/standings" className="min-h-11 flex items-center cursor-pointer text-xs font-bold uppercase tracking-wider text-primary hover:underline">
                View all
              </Link>
            </div>

            {recentEvents.length === 0 ? (
              <div className="glass-card rounded-xl p-4 text-center text-xs text-text-medium">
                No past tournament records yet.
              </div>
            ) : (
              recentEvents.map((event) => (
                <Link
                  key={event.tournament_id}
                  href={`/tournament/standings?tournamentId=${encodeURIComponent(event.tournament_id)}`}
                  className="glass-card flex items-center justify-between gap-4 rounded-xl p-4 transition-colors hover:bg-surface-high/70"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-border bg-surface-container">
                      <MaterialIcon
                        name={event.results_released ? "emoji_events" : "lock"}
                        className={event.results_released ? "text-primary" : "text-text-medium"}
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-text-high">{event.tournament_name}</h3>
                      <p className="text-sm text-text-medium">
                        {event.results_released ? "Results Released" : "Results Locked"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    {event.results_released && event.player_attempt?.rank ? (
                      <>
                        <p className="font-bold text-on-surface">#{event.player_attempt.rank}</p>
                        <p className="text-xs text-text-medium">{event.player_attempt.final_score ?? 0} pts</p>
                      </>
                    ) : (
                      <p className="text-xs text-text-medium">{event.results_released ? "Participated" : "Locked"}</p>
                    )}
                  </div>
                </Link>
              ))
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
