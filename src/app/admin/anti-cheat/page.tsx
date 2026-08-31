"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type TelemetryReport = {
  attempt_id: string;
  player_name: string;
  tournament_name: string;
  event_type: string;
  slot_number: number | null;
  occurred_at: string;
  metadata: Record<string, unknown>;
};

export default function AdminAntiCheatPage() {
  const [reports, setReports] = useState<TelemetryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("ALL");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/fairplay/reports")
      .then((res) => (res.ok ? res.json() : { reports: [] }))
      .then((data) => {
        if (active) setReports(data.reports || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const eventBadge = (type: string) => {
    switch (type) {
      case "DEVTOOLS_OPENED":
        return <span className="rounded-full bg-red-400/20 px-2.5 py-0.5 text-xs font-bold text-red-300 border border-red-400/30">Devtools Detected</span>;
      case "FULLSCREEN_EXIT":
        return <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-300 border border-amber-400/30">Fullscreen Exited</span>;
      case "VISIBILITY_HIDDEN":
        return <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-300 border border-amber-400/30">Tab Switched</span>;
      case "WINDOW_BLUR":
        return <span className="rounded-full bg-slate-400/20 px-2.5 py-0.5 text-xs font-bold text-slate-300 border border-slate-400/30">Window Blur</span>;
      case "COPY_PASTE_ATTEMPT":
        return <span className="rounded-full bg-red-400/20 px-2.5 py-0.5 text-xs font-bold text-red-300 border border-red-400/30">Copy / Paste Blocked</span>;
      default:
        return <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold text-primary border border-primary/30">{type}</span>;
    }
  };

  const filtered = filterType === "ALL" ? reports : reports.filter((r) => r.event_type === filterType);

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Fair Play Telemetry
              </span>
              <span className="text-xs text-text-medium">• Anti-Cheat Auditing</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Anti-Cheat Incident Feed</h1>
            <p className="mt-1 text-sm text-text-medium">
              Real-time audit log of browser tab switches, devtools inspection, fullscreen exits, and anomalous timing.
            </p>
          </div>

          <Link
            href="/admin/disputes"
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-low px-4 text-xs font-bold uppercase tracking-wider text-text-high hover:bg-surface-high"
          >
            <MaterialIcon name="gavel" className="text-[18px]" />
            Dispute Console
          </Link>
        </header>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-text-medium">Infraction Type:</span>
            {["ALL", "VISIBILITY_HIDDEN", "DEVTOOLS_OPENED", "FULLSCREEN_EXIT", "WINDOW_BLUR", "COPY_PASTE_ATTEMPT"].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`rounded-lg px-3 py-1 text-xs font-bold uppercase tracking-wider transition-colors ${
                  filterType === t
                    ? "bg-primary text-background"
                    : "border border-outline-variant/30 text-text-medium hover:bg-surface-high"
                }`}
              >
                {t.replace(/_/g, " ")}
              </button>
            ))}
          </div>
          <span className="text-xs text-text-medium">{filtered.length} Telemetry Events</span>
        </div>

        {/* Incidents Table */}
        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Player & Tournament</th>
                  <th className="px-3 py-3.5 text-center">Infraction Event</th>
                  <th className="px-3 py-3.5 text-center">Slot</th>
                  <th className="px-3 py-3.5 text-center">Timestamp</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      Loading telemetry logs...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      No Fair Play infractions recorded. All live attempts are playing cleanly.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r, idx) => (
                    <tr key={idx} className="transition-colors hover:bg-white/[0.02]">
                      <td className="py-4 pl-6 pr-3">
                        <div className="font-bold text-text-high">{r.player_name}</div>
                        <div className="text-xs text-text-medium">{r.tournament_name}</div>
                      </td>
                      <td className="px-3 py-4 text-center">
                        {eventBadge(r.event_type)}
                      </td>
                      <td className="px-3 py-4 text-center font-mono text-xs text-text-high">
                        {r.slot_number ? `Slot #${r.slot_number}` : "Lobby / Pre-match"}
                      </td>
                      <td className="px-3 py-4 text-center font-mono text-xs text-text-medium">
                        {new Date(r.occurred_at).toLocaleTimeString()}
                      </td>
                      <td className="py-4 pl-3 pr-6 text-right font-mono text-xs text-text-medium">
                        {JSON.stringify(r.metadata)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
