"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type Tournament = {
  id: string;
  name: string;
  season_name: string;
  opens_at: string;
  latest_start_at: string;
  closes_at: string;
  results_release_at: string;
  attempt_duration_seconds: number;
  question_count: number;
  results_mode: string;
  published_at: string | null;
  force_closed_at: string | null;
  manual_results_published_at: string | null;
};

export default function AdminTournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/tournaments")
      .then((res) => (res.ok ? res.json() : { tournaments: [] }))
      .then((data) => {
        if (active) setTournaments(data.tournaments || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const getStatusBadge = (t: Tournament) => {
    if (t.force_closed_at) return <span className="rounded-full bg-red-400/20 px-2.5 py-0.5 text-xs font-bold text-red-300">Force Closed</span>;
    if (t.manual_results_published_at) return <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold text-primary">Results Released</span>;
    if (t.published_at) return <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-bold text-emerald-300">Published / Live</span>;
    return <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">Draft (Unpublished)</span>;
  };

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Tournament Manager
              </span>
              <span className="text-xs text-text-medium">• Lifecycle & Schedules</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Tournaments</h1>
            <p className="mt-1 text-sm text-text-medium">
              Create, configure equivalence blueprint slots, publish, and supervise live matches.
            </p>
          </div>

          <Link
            href="/admin/tournaments/new"
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] transition-transform hover:-translate-y-0.5"
          >
            <MaterialIcon name="add" className="text-[18px]" />
            New Tournament
          </Link>
        </header>

        {/* Tournament Cards */}
        {loading ? (
          <div className="flex min-h-64 items-center justify-center p-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : tournaments.length === 0 ? (
          <div className="glass-card rounded-2xl border border-outline-variant/30 p-12 text-center text-sm text-text-medium">
            No tournaments authored yet. Click &quot;New Tournament&quot; above to create your first draft.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {tournaments.map((t) => (
              <article
                key={t.id}
                className="glass-card flex flex-col justify-between gap-4 rounded-2xl border border-outline-variant/30 p-6 transition-all hover:border-primary/40 sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-text-medium">{t.season_name}</span>
                    {getStatusBadge(t)}
                    <span className="rounded-full border border-outline-variant/30 bg-surface-container px-2 py-0.5 text-xs text-text-medium">
                      {t.question_count} Questions • {Math.round(t.attempt_duration_seconds / 60)}m Attempt Limit
                    </span>
                  </div>

                  <h3 className="text-xl font-bold text-text-high">{t.name}</h3>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-text-medium sm:grid-cols-4">
                    <div>
                      <span className="opacity-70">Opens: </span>
                      <span className="font-semibold text-text-high">{new Date(t.opens_at).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="opacity-70">Latest Start: </span>
                      <span className="font-semibold text-text-high">{new Date(t.latest_start_at).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="opacity-70">Closes: </span>
                      <span className="font-semibold text-text-high">{new Date(t.closes_at).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="opacity-70">Results: </span>
                      <span className="font-semibold text-text-high">{new Date(t.results_release_at).toLocaleString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/admin/tournaments/${t.id}/blueprint`}
                    className="flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-low px-3.5 text-xs font-bold uppercase tracking-wider text-text-high hover:bg-surface-high"
                  >
                    <MaterialIcon name="architecture" className="text-[16px]" />
                    Blueprint Slots
                  </Link>
                  <Link
                    href={`/admin/tournaments/${t.id}/console`}
                    className="flex min-h-10 items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20"
                  >
                    <MaterialIcon name="dashboard" className="text-[16px]" />
                    Live Console
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
