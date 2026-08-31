"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";
import { downloadCsv } from "@/lib/export/csv";

type SeasonStandingRow = {
  season_id: string;
  season_name: string;
  season_number: number;
  rank: number;
  user_id: string;
  display_name: string;
  total_points: number;
  tournaments_played: number;
  tournaments_won: number;
  podium_finishes: number;
  correct_count: number;
  total_questions: number;
  accuracy_percentage: number;
  total_time_ms: number;
  is_you: boolean;
};

export function SeasonStandingsPanel({ seasonId }: { seasonId?: string }) {
  const [standings, setStandings] = useState<SeasonStandingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const url = seasonId ? `/api/season/standings?seasonId=${encodeURIComponent(seasonId)}` : "/api/season/standings";
    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Could not load season standings" }));
          throw new Error(err.error || "Could not load season standings");
        }
        return res.json() as Promise<{ standings: SeasonStandingRow[] }>;
      })
      .then((payload) => {
        if (active) {
          setStandings(payload.standings ?? []);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message || "Failed to load season championship standings.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [seasonId]);

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Loading season standings...</span>
        </div>
      </div>
    );
  }

  if (standings.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl border border-outline-variant/30 bg-surface-high text-primary">
          <MaterialIcon name="emoji_events" className="text-[32px]" />
        </div>
        <h2 className="text-2xl font-bold text-text-high">No Season Standings Yet</h2>
        <p className="text-sm text-text-medium max-w-md">
          {error || "No tournaments have released final results for this season yet. Ranks will update as soon as the first tournament concludes!"}
        </p>
        <div className="mt-4 flex gap-3">
          <Link href="/" className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-background uppercase tracking-wider">
            Return Home
          </Link>
          <Link href="/tournament/lobby" className="rounded-lg border border-outline-variant/30 px-4 py-2.5 text-xs font-bold text-text-high uppercase tracking-wider hover:bg-white/5">
            Tournament Lobby
          </Link>
        </div>
      </div>
    );
  }

  const first = standings[0];
  const seasonName = first?.season_name || "Season Championship";

  const top1 = standings.find((s) => s.rank === 1);
  const top2 = standings.find((s) => s.rank === 2);
  const top3 = standings.find((s) => s.rank === 3);

  function exportSeasonStandings() {
    const headers = [
      "Rank",
      "Player",
      "Total Points",
      "Tournaments Played",
      "Tournaments Won",
      "Podium Finishes",
      "Correct Answers",
      "Total Questions",
      "Accuracy Percentage",
    ];
    const rows = standings.map((s) => [
      s.rank,
      s.display_name,
      s.total_points,
      s.tournaments_played,
      s.tournaments_won,
      s.podium_finishes,
      s.correct_count,
      s.total_questions,
      `${s.accuracy_percentage}%`,
    ]);
    downloadCsv(`${seasonName.replace(/[^a-zA-Z0-9_-]/g, "_")}-standings`, headers, rows);
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      {/* Navigation Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
              Championship
            </span>
            <span className="text-xs text-text-medium">• All Released Tournaments</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high sm:text-4xl">
            {seasonName} Standings
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportSeasonStandings}
            className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-low px-4 text-xs font-bold uppercase tracking-wider text-text-medium transition-colors hover:bg-surface-high hover:text-text-high"
          >
            <MaterialIcon name="download" className="text-[16px]" />
            Export CSV
          </button>
          <Link
            href="/tournament/standings"
            className="flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-low px-4 text-xs font-bold uppercase tracking-wider text-text-medium transition-colors hover:bg-surface-high hover:text-text-high"
          >
            <MaterialIcon name="emoji_events" className="text-[16px]" />
            Tournament Standings
          </Link>
          <Link
            href="/profile"
            className="flex min-h-10 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-4 text-xs font-bold uppercase tracking-wider text-primary transition-colors hover:bg-primary/20"
          >
            <MaterialIcon name="person" className="text-[16px]" />
            My Profile
          </Link>
        </div>
      </div>

      {/* Podium Cards for Top 3 */}
      {standings.length >= 3 ? (
        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-3 sm:items-end">
          {/* 2nd Place */}
          {top2 ? (
            <div className="glass-card relative flex flex-col items-center rounded-2xl border border-slate-400/30 p-5 text-center order-2 sm:order-1 sm:h-64 sm:justify-center">
              <div className="absolute -top-3.5 flex items-center gap-1 rounded-full border border-slate-300 bg-slate-200/90 px-3 py-0.5 text-xs font-black text-slate-900 shadow-md">
                <MaterialIcon name="military_tech" className="text-[14px]" filled />
                #2 2ND PLACE
              </div>
              <div className="mt-2 grid h-14 w-14 place-items-center rounded-full border-2 border-slate-300 bg-surface-high text-xl font-bold text-slate-200">
                {top2.display_name.charAt(0)}
              </div>
              <Link href={`/profile/${top2.user_id}`} className="mt-2 font-bold text-text-high hover:text-primary">
                {top2.display_name}
              </Link>
              <p className="mt-1 text-2xl font-extrabold text-slate-200">{top2.total_points.toLocaleString()} pts</p>
              <p className="mt-1 text-xs text-text-medium">{top2.tournaments_played} tournaments • {top2.accuracy_percentage}% acc</p>
            </div>
          ) : null}

          {/* 1st Place */}
          {top1 ? (
            <div className="glass-card relative flex flex-col items-center rounded-2xl border-2 border-amber-400/60 bg-surface-high/90 p-6 text-center shadow-[0_0_30px_rgba(251,191,36,0.18)] order-1 sm:order-2 sm:h-72 sm:justify-center">
              <div className="absolute -top-4 flex items-center gap-1 rounded-full border border-amber-300 bg-amber-400 px-3.5 py-1 text-xs font-black text-amber-950 shadow-lg">
                <MaterialIcon name="emoji_events" className="text-[16px]" filled />
                #1 CHAMPION
              </div>
              <div className="mt-1 grid h-16 w-16 place-items-center rounded-full border-2 border-amber-400 bg-surface-highest text-2xl font-black text-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.4)]">
                {top1.display_name.charAt(0)}
              </div>
              <Link href={`/profile/${top1.user_id}`} className="mt-2 text-lg font-black text-text-high hover:text-primary">
                {top1.display_name}
              </Link>
              <p className="mt-1 text-3xl font-black text-amber-300">{top1.total_points.toLocaleString()} pts</p>
              <p className="mt-1 text-xs font-medium text-text-medium">{top1.tournaments_won} wins • {top1.accuracy_percentage}% acc</p>
            </div>
          ) : null}

          {/* 3rd Place */}
          {top3 ? (
            <div className="glass-card relative flex flex-col items-center rounded-2xl border border-amber-700/30 p-5 text-center order-3 sm:h-56 sm:justify-center">
              <div className="absolute -top-3.5 flex items-center gap-1 rounded-full border border-amber-700/40 bg-amber-700/80 px-3 py-0.5 text-xs font-black text-amber-100 shadow-md">
                <MaterialIcon name="military_tech" className="text-[14px]" filled />
                #3 3RD PLACE
              </div>
              <div className="mt-2 grid h-12 w-12 place-items-center rounded-full border-2 border-amber-600 bg-surface-high text-lg font-bold text-amber-500">
                {top3.display_name.charAt(0)}
              </div>
              <Link href={`/profile/${top3.user_id}`} className="mt-2 font-bold text-text-high hover:text-primary">
                {top3.display_name}
              </Link>
              <p className="mt-1 text-2xl font-extrabold text-amber-500">{top3.total_points.toLocaleString()} pts</p>
              <p className="mt-1 text-xs text-text-medium">{top3.tournaments_played} tournaments • {top3.accuracy_percentage}% acc</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Season Leaderboard Table */}
      <section className="glass-card flex flex-col gap-4 rounded-2xl p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MaterialIcon name="leaderboard" className="text-[22px] text-primary" />
            <h2 className="text-lg font-bold tracking-tight text-text-high">Championship Leaderboard</h2>
          </div>
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">
            {standings.length} Competitors
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
              <tr>
                <th className="py-3 px-3 text-center">Rank</th>
                <th className="py-3 px-3">Player</th>
                <th className="py-3 px-3 text-center">Tournaments</th>
                <th className="py-3 px-3 text-center">Wins</th>
                <th className="py-3 px-3 text-center">Podiums</th>
                <th className="py-3 px-3 text-center">Accuracy</th>
                <th className="py-3 px-3 text-right">Total Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {standings.map((row) => (
                <tr
                  key={row.user_id}
                  className={`transition-colors ${
                    row.is_you
                      ? "bg-primary/10 font-semibold"
                      : "hover:bg-white/[0.02]"
                  }`}
                >
                  <td className="py-3.5 px-3 text-center whitespace-nowrap">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                        row.rank === 1
                          ? "bg-amber-400 text-amber-950 shadow-sm"
                          : row.rank === 2
                          ? "bg-slate-300 text-slate-900"
                          : row.rank === 3
                          ? "bg-amber-700 text-amber-100"
                          : "bg-surface-container text-text-medium"
                      }`}
                    >
                      {row.rank}
                    </span>
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/profile/${row.user_id}`}
                        className="font-bold text-text-high hover:text-primary transition-colors"
                      >
                        {row.display_name}
                      </Link>
                      {row.is_you ? (
                        <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-primary">
                          YOU
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-center text-text-medium">{row.tournaments_played}</td>
                  <td className="py-3.5 px-3 text-center">
                    {row.tournaments_won > 0 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-400">
                        <MaterialIcon name="emoji_events" className="text-[14px]" filled />
                        {row.tournaments_won}
                      </span>
                    ) : (
                      <span className="text-text-medium">0</span>
                    )}
                  </td>
                  <td className="py-3.5 px-3 text-center text-text-medium">{row.podium_finishes}</td>
                  <td className="py-3.5 px-3 text-center">
                    <span className="font-semibold text-text-high">{row.accuracy_percentage}%</span>
                  </td>
                  <td className="py-3.5 px-3 text-right">
                    <span className="text-base font-black text-primary">
                      {row.total_points.toLocaleString()}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
