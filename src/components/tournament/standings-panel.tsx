"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { Countdown } from "@/components/countdown";
import { MaterialIcon } from "@/components/material-icon";
import { downloadCsv } from "@/lib/export/csv";
import { createClient } from "@/lib/supabase/client";

type StandingRow = {
  tournament_id: string;
  tournament_name: string;
  season_name: string;
  results_released: boolean;
  results_release_at: string;
  results_mode: string;
  closes_at: string;
  total_players: number;
  server_now: string;
  rank: number | null;
  user_id: string | null;
  display_name: string | null;
  final_score: number | null;
  raw_score: number | null;
  manual_adjustment: number | null;
  correct_count: number | null;
  question_count: number;
  total_time_ms: number | null;
  attempt_status: string | null;
  is_you: boolean;
};

export function StandingsPanel({ tournamentId }: { tournamentId?: string }) {
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [adminModal, setAdminModal] = useState<"withhold" | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  const first = standings[0];
  const resultsReleased = first?.results_released ?? false;

  const fetchStandings = useCallback(() => {
    const url = tournamentId ? `/api/tournament/standings?tournamentId=${encodeURIComponent(tournamentId)}` : "/api/tournament/standings";
    fetch(url)
      .then(async (response) => {
        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: "Could not load standings" }));
          throw new Error(err.error || "Could not load standings");
        }
        return response.json() as Promise<{ standings: StandingRow[] }>;
      })
      .then((payload) => {
        setStandings(payload.standings ?? []);
      })
      .catch((err: Error) => {
        setMessage(err.message || "Failed to load tournament standings. Please sign in.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, [tournamentId]);

  useEffect(() => {
    fetchStandings();
  }, [fetchStandings]);

  // Realtime subscription for instant results release update
  useEffect(() => {
    if (!first?.tournament_id) return;
    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`standings:${first.tournament_id}`)
        .on("broadcast", { event: "results_released" }, () => {
          fetchStandings();
        })
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    } catch {
      // Non-blocking fallback
    }
  }, [first?.tournament_id, fetchStandings]);

  async function handleReleaseResults() {
    if (!first) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/tournaments/release-results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: first.tournament_id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not release results");
      setMessage("Tournament results successfully released to all participants.");
      fetchStandings();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Could not release results. Admin authorization required.");
    } finally {
      setPending(false);
    }
  }

  async function handleWithholdResults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!first) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/tournaments/withhold-results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: first.tournament_id, reason: form.get("reason") }),
      });
      if (!response.ok) throw new Error();
      setMessage("Tournament results have been withheld for investigation.");
      setAdminModal(null);
      fetchStandings();
    } catch {
      setMessage("Could not withhold results.");
    } finally {
      setPending(false);
    }
  }

  function exportStandings() {
    if (!first) return;
    const headers = [
      "Rank",
      "Player",
      "Final Score",
      "Raw Score",
      "Adjustment",
      "Correct Answers",
      "Total Questions",
      "Total Time (ms)",
      "Status",
    ];
    const rows = standings.map((s) => [
      s.rank ?? "—",
      s.display_name ?? "Anonymous",
      s.final_score ?? 0,
      s.raw_score ?? 0,
      s.manual_adjustment ?? 0,
      s.correct_count ?? 0,
      s.question_count,
      s.total_time_ms ?? 0,
      s.attempt_status ?? "ACTIVE",
    ]);
    downloadCsv(`${first.tournament_name || "tournament"}-standings`, headers, rows);
  }

  const formatSeconds = (ms: number | null) => {
    if (ms == null) return "—";
    return `${(ms / 1000).toFixed(1)}s`;
  };

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Loading tournament standings...</span>
        </div>
      </div>
    );
  }

  if (standings.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl border border-outline-variant/30 bg-surface-high text-primary">
          <MaterialIcon name="leaderboard" className="text-[32px]" />
        </div>
        <h2 className="text-2xl font-bold text-text-high">No Tournament Standings Available</h2>
        <p className="text-sm text-text-medium max-w-md">
          {message || "There are no tournament attempt records to display right now. Check back once a tournament has started."}
        </p>
        <div className="mt-4 flex gap-3">
          <Link href="/" className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-background uppercase tracking-wider">
            Return Home
          </Link>
          <Link href="/season/standings" className="rounded-lg border border-outline-variant/30 px-4 py-2.5 text-xs font-bold text-text-high uppercase tracking-wider hover:bg-white/5">
            Season Championship
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-8">
      <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">{first?.season_name ?? "Season 1"}</span>
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">{first?.tournament_name ?? "Tournament Leaderboard"}</h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            {resultsReleased ? "Official finalized standings and performance metrics." : "Results are locked until the scheduled release time."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resultsReleased ? (
            <button
              type="button"
              onClick={exportStandings}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-outline-variant/30 px-4 text-xs font-semibold text-on-surface-variant hover:bg-white/5 hover:text-on-surface"
            >
              <MaterialIcon name="download" className="text-[19px]" /> Export CSV
            </button>
          ) : null}
          <Link href="/season/standings" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-primary/40 bg-primary/15 px-4 text-xs font-bold text-primary hover:bg-primary/25">
            <MaterialIcon name="leaderboard" className="text-[19px]" /> Season Championship
          </Link>
          <Link href="/tournament/lobby" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-outline-variant/30 px-4 text-xs font-semibold text-on-surface-variant hover:bg-white/5 hover:text-on-surface">
            <MaterialIcon name="meeting_room" className="text-[19px]" /> Lobby
          </Link>
          <button type="button" onClick={handleReleaseResults} disabled={pending} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-primary/30 bg-primary/15 px-4 text-xs font-semibold text-primary transition-colors hover:bg-primary/25 disabled:opacity-50">
            <MaterialIcon name="publish" className="text-[19px]" /> Release Results
          </button>
          <button type="button" onClick={() => setAdminModal("withhold")} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-red-300/30 bg-red-300/10 px-4 text-xs font-semibold text-red-200 transition-colors hover:bg-red-300/20">
            <MaterialIcon name="lock" className="text-[19px]" /> Withhold
          </button>
        </div>
      </header>

      {message ? <p role="status" className="relative z-10 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm text-primary">{message}</p> : null}

      {!resultsReleased ? (
        <section className="glass-card relative z-10 flex flex-col items-center justify-center rounded-2xl p-8 text-center sm:p-12">
          <span className="mb-4 grid h-16 w-16 place-items-center rounded-full border border-primary/30 bg-primary/10 text-primary">
            <MaterialIcon name="lock_clock" className="text-[34px]" />
          </span>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Results Pending</span>
          <h2 className="mt-2 text-2xl font-bold text-on-surface">Official Standings Locked</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-on-surface-variant">
            To prevent leaking answers or unfair pacing advantages, ranks and breakdown scores are hidden until all competitors finish.
          </p>
          <div className="mt-6 w-full max-w-sm">
            <Countdown target={first?.results_release_at} serverNow={first?.server_now} />
          </div>
        </section>
      ) : null}

      {resultsReleased && standings.length >= 3 ? (
        <div className="relative z-10 grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3 sm:items-end">
          {standings[1] ? (
            <div className="glass-card flex flex-col items-center rounded-2xl border border-slate-300/30 p-5 text-center order-2 sm:order-1 sm:h-56 sm:justify-center">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">#2 Second Place</span>
              <h3 className="mt-1 text-lg font-bold text-on-surface">{standings[1].display_name}</h3>
              <p className="mt-1 text-2xl font-extrabold text-slate-200">{standings[1].final_score?.toLocaleString()} pts</p>
              <p className="mt-1 text-xs text-on-surface-variant">{standings[1].correct_count}/{standings[1].question_count} Correct · {formatSeconds(standings[1].total_time_ms)}</p>
            </div>
          ) : null}
          {standings[0] ? (
            <div className="glass-card flex flex-col items-center rounded-2xl border-2 border-primary/60 bg-surface-high/80 p-6 text-center shadow-[0_0_30px_rgba(125,211,252,0.18)] order-1 sm:order-2 sm:h-64 sm:justify-center">
              <span className="flex items-center gap-1 rounded-full bg-primary/20 px-3 py-0.5 text-xs font-black text-primary">
                <MaterialIcon name="emoji_events" className="text-[14px]" filled /> #1 CHAMPION
              </span>
              <h3 className="mt-2 text-xl font-bold text-on-surface">{standings[0].display_name}</h3>
              <p className="mt-1 text-3xl font-black text-primary">{standings[0].final_score?.toLocaleString()} pts</p>
              <p className="mt-1 text-xs font-medium text-on-surface-variant">{standings[0].correct_count}/{standings[0].question_count} Correct · {formatSeconds(standings[0].total_time_ms)}</p>
            </div>
          ) : null}
          {standings[2] ? (
            <div className="glass-card flex flex-col items-center rounded-2xl border border-amber-600/30 p-5 text-center order-3 sm:h-52 sm:justify-center">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-500">#3 Third Place</span>
              <h3 className="mt-1 text-lg font-bold text-on-surface">{standings[2].display_name}</h3>
              <p className="mt-1 text-2xl font-extrabold text-amber-500">{standings[2].final_score?.toLocaleString()} pts</p>
              <p className="mt-1 text-xs text-on-surface-variant">{standings[2].correct_count}/{standings[2].question_count} Correct · {formatSeconds(standings[2].total_time_ms)}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <section className="glass-card relative z-10 overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              <tr>
                <th className="py-4 pl-6 pr-3">Rank</th>
                <th className="px-3 py-4">Player</th>
                <th className="px-3 py-4 text-center">Score</th>
                <th className="px-3 py-4 text-center">Accuracy</th>
                <th className="px-3 py-4 text-center">Speed</th>
                <th className="px-3 py-4 text-center">Status</th>
                <th className="py-4 pl-3 pr-6 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {standings.map((row, idx) => (
                <tr key={row.user_id || idx} className={`transition-colors ${row.is_you ? "bg-primary/10" : "hover:bg-surface-high/40"}`}>
                  <td className="py-4 pl-6 pr-3 font-mono font-bold">
                    {resultsReleased ? (
                      <span className={`inline-grid h-7 w-7 place-items-center rounded-full text-xs ${row.rank === 1 ? "bg-primary text-background font-extrabold" : "bg-surface-container text-on-surface"}`}>
                        {row.rank ?? "—"}
                      </span>
                    ) : (
                      <span className="text-on-surface-variant">#?</span>
                    )}
                  </td>
                  <td className="px-3 py-4 font-medium">
                    <div className="flex items-center gap-2">
                      <span className="text-on-surface">{row.display_name ?? "Locked Participant"}</span>
                      {row.is_you ? <span className="rounded bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary">YOU</span> : null}
                    </div>
                  </td>
                  <td className="px-3 py-4 text-center font-bold text-primary">
                    {resultsReleased ? (
                      <span>
                        {row.final_score?.toLocaleString()}
                        {row.manual_adjustment ? (
                          <span className="ml-1 text-[10px] text-primary/70">({row.manual_adjustment > 0 ? `+${row.manual_adjustment}` : row.manual_adjustment})</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-xs text-on-surface-variant">Locked</span>
                    )}
                  </td>
                  <td className="px-3 py-4 text-center text-xs text-on-surface-variant">
                    {resultsReleased ? `${row.correct_count ?? 0}/${row.question_count}` : "—"}
                  </td>
                  <td className="px-3 py-4 text-center text-xs text-on-surface-variant font-mono">
                    {resultsReleased ? formatSeconds(row.total_time_ms) : "—"}
                  </td>
                  <td className="px-3 py-4 text-center text-xs">
                    <span className="rounded-full bg-surface-container px-2.5 py-0.5 text-on-surface-variant">
                      {row.attempt_status ?? "ACTIVE"}
                    </span>
                  </td>
                  <td className="py-4 pl-3 pr-6 text-right">
                    {resultsReleased && row.user_id ? (
                      <Link href={`/profile/${row.user_id}`} className="text-xs font-semibold text-primary hover:underline">
                        Profile
                      </Link>
                    ) : (
                      <span className="text-xs text-on-surface-variant/40">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {adminModal === "withhold" ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-on-surface">Withhold Tournament Results</h2>
            <p className="mt-2 text-sm text-on-surface-variant">
              Lock results while investigating a dispute or cheating flag.
            </p>
            <form onSubmit={handleWithholdResults} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                Reason for Withholding
                <textarea name="reason" rows={3} required placeholder="Enter justification..." className="rounded-lg border border-outline-variant/30 bg-surface-low p-2.5 text-sm text-on-surface" />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdminModal(null)} className="min-h-10 cursor-pointer rounded-lg border border-outline-variant/30 px-4 text-xs font-bold text-on-surface-variant hover:bg-white/5">
                  Cancel
                </button>
                <button type="submit" disabled={pending} className="min-h-10 cursor-pointer rounded-lg bg-red-400 px-4 text-xs font-bold text-background hover:bg-red-300 disabled:opacity-50">
                  {pending ? "Locking..." : "Confirm Withhold"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
