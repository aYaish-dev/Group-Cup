"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type Tournament = {
  id: string;
  name: string;
  season_name: string;
  closes_at: string;
  results_release_at: string;
  results_mode: string;
  manual_results_published_at: string | null;
  manual_results_withheld_at: string | null;
  manual_results_withheld_reason: string | null;
};

export default function AdminResultsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const loadData = () => {
    fetch("/api/admin/tournaments")
      .then((res) => (res.ok ? res.json() : { tournaments: [] }))
      .then((data) => setTournaments(data.tournaments || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  async function handleRelease(tournamentId: string) {
    setPendingId(tournamentId);
    setMessage("");
    try {
      const res = await fetch("/api/admin/tournaments/release-results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to release results");
      setMessage("Results published successfully!");
      loadData();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Failed to release results");
    } finally {
      setPendingId(null);
    }
  }

  async function handleWithhold(tournamentId: string) {
    const reason = prompt("Enter the dispute or investigation reason for withholding results:");
    if (!reason) return;
    setPendingId(tournamentId);
    setMessage("");
    try {
      const res = await fetch("/api/admin/tournaments/withhold-results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to withhold results");
      setMessage("Tournament results withheld for dispute review.");
      loadData();
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Failed to withhold results");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Standings & Results
              </span>
              <span className="text-xs text-text-medium">• Publication Control</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Results & Standings Release</h1>
            <p className="mt-1 text-sm text-text-medium">
              Supervise results release timing, publish manual results after closure, or withhold standings during dispute investigations.
            </p>
          </div>

          <Link
            href="/tournament/standings"
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-low px-4 text-xs font-bold uppercase tracking-wider text-text-high hover:bg-surface-high"
          >
            <MaterialIcon name="leaderboard" className="text-[18px]" />
            Public Leaderboard
          </Link>
        </header>

        {message ? (
          <div role="status" className="rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm text-primary">
            {message}
          </div>
        ) : null}

        {/* Results Manager Table */}
        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Tournament & Season</th>
                  <th className="px-3 py-3.5 text-center">Mode</th>
                  <th className="px-3 py-3.5 text-center">Scheduled Release</th>
                  <th className="px-3 py-3.5 text-center">Current Status</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      Loading tournament results data...
                    </td>
                  </tr>
                ) : tournaments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      No tournaments found.
                    </td>
                  </tr>
                ) : (
                  tournaments.map((t) => {
                    const isWithheld = Boolean(t.manual_results_withheld_at);
                    const isReleased = Boolean(t.manual_results_published_at) && !isWithheld;
                    return (
                      <tr key={t.id} className="transition-colors hover:bg-white/[0.02]">
                        <td className="py-4 pl-6 pr-3">
                          <div className="font-bold text-text-high">{t.name}</div>
                          <span className="text-xs text-text-medium">{t.season_name}</span>
                        </td>
                        <td className="px-3 py-4 text-center">
                          <span className="rounded-full border border-outline-variant/30 bg-surface-container px-2.5 py-0.5 font-mono text-[10px] uppercase text-text-medium">
                            {t.results_mode}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-center font-mono text-xs text-text-medium">
                          {new Date(t.results_release_at).toLocaleString()}
                        </td>
                        <td className="px-3 py-4 text-center">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              isWithheld
                                ? "bg-amber-400/20 text-amber-300 border border-amber-400/30"
                                : isReleased
                                ? "bg-emerald-400/20 text-emerald-300 border border-emerald-400/30"
                                : "bg-surface-container text-text-medium border border-outline-variant/30"
                            }`}
                          >
                            {isWithheld ? "Withheld" : isReleased ? "Released" : "Pending Release"}
                          </span>
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleRelease(t.id)}
                              disabled={pendingId === t.id}
                              className="rounded-lg bg-primary/15 border border-primary/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/25 disabled:opacity-50"
                            >
                              Release
                            </button>
                            <button
                              type="button"
                              onClick={() => handleWithhold(t.id)}
                              disabled={pendingId === t.id}
                              className="rounded-lg bg-red-400/10 border border-red-400/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-400/20 disabled:opacity-50"
                            >
                              Withhold
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
