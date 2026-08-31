"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";
import { downloadCsv } from "@/lib/export/csv";

type TournamentAttempt = {
  attempt_id: string;
  tournament_id: string;
  tournament_name: string;
  player_user_id: string;
  player_name: string;
  player_email: string;
  status: string;
  started_at: string;
  expires_at: string;
  completed_at: string | null;
  current_slot_number: number;
  raw_score: number;
  manual_adjustment: number;
  final_score: number;
  correct_count: number;
  total_time_ms: number;
  fairplay_infractions_count: number;
  latest_infraction_type: string | null;
  latest_infraction_at: string | null;
};

type TournamentOverview = {
  id: string;
  name: string;
  slug: string;
  published_at: string | null;
  force_closed_at: string | null;
  closes_at: string;
  results_released: boolean;
};

export function DisputeConsole({ tournamentId }: { tournamentId?: string }) {
  const [tournaments, setTournaments] = useState<TournamentOverview[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>(tournamentId || "");
  const [attempts, setAttempts] = useState<TournamentAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeModal, setActiveModal] = useState<
    | { type: "adjust"; attempt: TournamentAttempt }
    | { type: "disqualify"; attempt: TournamentAttempt }
    | { type: "forceClose"; tournamentId: string }
    | { type: "withhold"; tournamentId: string }
    | null
  >(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Load Tournaments for Dropdown if not specified
  useEffect(() => {
    fetch("/api/admin/tournaments")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<{ tournaments?: TournamentOverview[] }>;
      })
      .then((payload) => {
        if (payload.tournaments && payload.tournaments.length > 0) {
          setTournaments(payload.tournaments);
          if (!selectedTournamentId) {
            setSelectedTournamentId(payload.tournaments[0].id);
          }
        }
      })
      .catch(() => {
        // Handled via empty state
      });
  }, [selectedTournamentId]);

  const fetchAttempts = useCallback(() => {
    if (!selectedTournamentId) return;
    fetch(`/api/admin/tournaments/${encodeURIComponent(selectedTournamentId)}/attempts`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load attempts");
        return res.json() as Promise<{ attempts: TournamentAttempt[] }>;
      })
      .then((payload) => {
        setAttempts(payload.attempts ?? []);
      })
      .catch((err: Error) => {
        setMessage({ type: "error", text: err.message });
      })
      .finally(() => {
        setLoading(false);
      });
  }, [selectedTournamentId]);

  useEffect(() => {
    let active = true;
    if (!selectedTournamentId) {
      return;
    }
    fetch(`/api/admin/tournaments/${encodeURIComponent(selectedTournamentId)}/attempts`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load attempts");
        return res.json() as Promise<{ attempts: TournamentAttempt[] }>;
      })
      .then((payload) => {
        if (active) setAttempts(payload.attempts ?? []);
      })
      .catch((err: Error) => {
        if (active) setMessage({ type: "error", text: err.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTournamentId]);

  async function handleAdjustScore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeModal || activeModal.type !== "adjust") return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);

    try {
      const res = await fetch("/api/admin/attempts/adjust", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          attemptId: activeModal.attempt.attempt_id,
          adjustment: Number(form.get("adjustment")),
          reason: form.get("reason"),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to adjust score");
      setMessage({ type: "success", text: "Score adjustment applied successfully." });
      setActiveModal(null);
      fetchAttempts();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to adjust score" });
    } finally {
      setPending(false);
    }
  }

  async function handleDisqualify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeModal || activeModal.type !== "disqualify") return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);

    try {
      const res = await fetch(`/api/admin/attempts/${encodeURIComponent(activeModal.attempt.attempt_id)}/disqualify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reason: form.get("reason"),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to disqualify attempt");
      setMessage({ type: "success", text: "Player attempt disqualified." });
      setActiveModal(null);
      fetchAttempts();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to disqualify attempt" });
    } finally {
      setPending(false);
    }
  }

  async function handleForceClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeModal || activeModal.type !== "forceClose") return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);

    try {
      const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(activeModal.tournamentId)}/force-close`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reason: form.get("reason"),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to force close tournament");
      setMessage({ type: "success", text: "Tournament emergency force closed. All attempts concluded." });
      setActiveModal(null);
      fetchAttempts();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to force close tournament" });
    } finally {
      setPending(false);
    }
  }

  async function handleReleaseResults() {
    if (!selectedTournamentId) return;
    setPending(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/tournaments/release-results", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: selectedTournamentId }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to release results");
      setMessage({ type: "success", text: "Official results released to all competitors!" });
      fetchAttempts();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to release results" });
    } finally {
      setPending(false);
    }
  }

  function exportAuditReport() {
    const tournamentName = tournaments.find((t) => t.id === selectedTournamentId)?.name || "tournament";
    const headers = [
      "Attempt ID",
      "Player Name",
      "Player Email",
      "Status",
      "Current Slot",
      "Final Score",
      "Raw Score",
      "Manual Adjustment",
      "Correct Count",
      "Total Time (ms)",
      "Infraction Count",
      "Latest Infraction Type",
      "Latest Infraction Time",
      "Started At",
      "Completed At",
    ];
    const rows = attempts.map((a) => [
      a.attempt_id,
      a.player_name,
      a.player_email,
      a.status,
      a.current_slot_number,
      a.final_score,
      a.raw_score,
      a.manual_adjustment,
      a.correct_count,
      a.total_time_ms,
      a.fairplay_infractions_count,
      a.latest_infraction_type ?? "None",
      a.latest_infraction_at ?? "—",
      a.started_at,
      a.completed_at ?? "—",
    ]);
    downloadCsv(`${tournamentName.replace(/[^a-zA-Z0-9_-]/g, "_")}-audit-report`, headers, rows);
  }

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
      {/* Header */}
      <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">Admin Command Center</span>
          <h1 className="text-3xl font-extrabold tracking-tight text-text-high">Tournament Dispute Console</h1>
          <p className="mt-1 text-sm text-text-medium">
            Monitor active attempts, review Fair Play infraction telemetry, adjust scores, and manage results release.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedTournamentId ? (
            <>
              <button
                type="button"
                onClick={exportAuditReport}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-outline-variant/30 px-4 text-xs font-bold uppercase tracking-wider text-text-medium hover:bg-surface-high hover:text-text-high"
              >
                <MaterialIcon name="download" className="text-[18px]" />
                Export Audit CSV
              </button>
              <Link
                href={`/admin/tournaments/${selectedTournamentId}/blueprint`}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-outline-variant/30 px-4 text-xs font-bold uppercase tracking-wider text-text-medium hover:bg-surface-high hover:text-text-high"
              >
                <MaterialIcon name="architecture" className="text-[18px]" />
                Blueprint Slots
              </Link>
              <button
                type="button"
                onClick={handleReleaseResults}
                disabled={pending}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-4 text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20 disabled:opacity-50"
              >
                <MaterialIcon name="publish" className="text-[18px]" />
                Release Results
              </button>
              <button
                type="button"
                onClick={() => setActiveModal({ type: "forceClose", tournamentId: selectedTournamentId })}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-400/10 px-4 text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-red-400/20"
              >
                <MaterialIcon name="emergency" className="text-[18px]" />
                Force Close
              </button>
            </>
          ) : null}
        </div>
      </header>

      {message ? (
        <div
          role="alert"
          className={`relative z-10 rounded-xl p-4 text-sm font-medium ${
            message.type === "success"
              ? "border border-primary/40 bg-primary/10 text-primary"
              : "border border-red-300/30 bg-red-300/10 text-red-100"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      {/* Tournament Selector */}
      {tournaments.length > 1 ? (
        <div className="relative z-10 flex items-center gap-3">
          <label className="text-xs font-bold uppercase tracking-wider text-text-medium">Select Tournament:</label>
          <select
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="min-h-11 rounded-lg border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {/* Attempts & Disputes Table */}
      <section className="glass-card relative z-10 overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-outline-variant/20 p-5">
          <div className="flex items-center gap-2">
            <MaterialIcon name="groups" className="text-[22px] text-primary" />
            <h2 className="text-lg font-bold tracking-tight text-text-high">Competitor Attempts ({attempts.length})</h2>
          </div>
          <button
            type="button"
            onClick={fetchAttempts}
            className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-primary hover:underline"
          >
            <MaterialIcon name="refresh" className="text-[16px]" /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="flex min-h-64 items-center justify-center p-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : attempts.length === 0 ? (
          <div className="p-12 text-center text-sm text-text-medium">
            No player attempts registered for this tournament yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Player</th>
                  <th className="px-3 py-3.5 text-center">Status</th>
                  <th className="px-3 py-3.5 text-center">Progress</th>
                  <th className="px-3 py-3.5 text-center">Score</th>
                  <th className="px-3 py-3.5 text-center">Fair Play Telemetry</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {attempts.map((att) => (
                  <tr key={att.attempt_id} className="transition-colors hover:bg-white/[0.02]">
                    <td className="py-4 pl-6 pr-3">
                      <div className="font-bold text-text-high">{att.player_name}</div>
                      <div className="text-xs text-text-medium">{att.player_email}</div>
                    </td>
                    <td className="px-3 py-4 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                          att.status === "COMPLETED"
                            ? "bg-primary/20 text-primary border border-primary/40"
                            : att.status === "IN_PROGRESS"
                            ? "bg-amber-400/20 text-amber-300 border border-amber-400/40"
                            : att.status === "DISQUALIFIED"
                            ? "bg-red-500/20 text-red-300 border border-red-500/40"
                            : "bg-surface-container text-text-medium"
                        }`}
                      >
                        {att.status}
                      </span>
                    </td>
                    <td className="px-3 py-4 text-center font-mono text-xs text-text-medium">
                      Slot #{att.current_slot_number}
                    </td>
                    <td className="px-3 py-4 text-center">
                      <div className="font-bold text-primary">{att.final_score.toLocaleString()} pts</div>
                      {att.manual_adjustment !== 0 ? (
                        <div className="text-[10px] text-amber-400">
                          Adj: {att.manual_adjustment > 0 ? `+${att.manual_adjustment}` : att.manual_adjustment}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-4 text-center">
                      {att.fairplay_infractions_count > 0 ? (
                        <div className="flex flex-col items-center gap-0.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-400/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-red-300">
                            <MaterialIcon name="warning" className="text-[12px]" />
                            {att.fairplay_infractions_count} {att.fairplay_infractions_count === 1 ? "Event" : "Events"}
                          </span>
                          <span className="text-[10px] text-text-medium">{att.latest_infraction_type}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-text-medium font-medium">Clean</span>
                      )}
                    </td>
                    <td className="py-4 pl-3 pr-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveModal({ type: "adjust", attempt: att })}
                          className="rounded-lg border border-outline-variant/30 px-3 py-1 text-xs font-bold text-text-high hover:bg-surface-high"
                        >
                          Adjust
                        </button>
                        {att.status !== "DISQUALIFIED" ? (
                          <button
                            type="button"
                            onClick={() => setActiveModal({ type: "disqualify", attempt: att })}
                            className="rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-1 text-xs font-bold text-red-300 hover:bg-red-400/20"
                          >
                            Disqualify
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Adjust Score Modal */}
      {activeModal?.type === "adjust" ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-text-high">Adjust Player Score</h2>
            <p className="mt-1 text-sm text-text-medium">
              Adjusting points for <span className="font-bold text-text-high">{activeModal.attempt.player_name}</span>.
            </p>
            <form onSubmit={handleAdjustScore} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                Point Adjustment (+/-)
                <input
                  type="number"
                  name="adjustment"
                  required
                  min={-10000}
                  max={10000}
                  defaultValue={0}
                  className="rounded-lg border border-outline-variant/30 bg-surface-low p-2.5 text-sm text-text-high"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                Justification / Audit Reason
                <textarea
                  name="reason"
                  rows={3}
                  required
                  placeholder="e.g. Corrected question #3 grading dispute..."
                  className="rounded-lg border border-outline-variant/30 bg-surface-low p-2.5 text-sm text-text-high"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-10 rounded-lg border border-outline-variant/30 px-4 text-xs font-bold text-text-medium hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="min-h-10 rounded-lg bg-primary px-4 text-xs font-bold text-background hover:bg-primary/90 disabled:opacity-50"
                >
                  {pending ? "Applying..." : "Apply Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Disqualify Attempt Modal */}
      {activeModal?.type === "disqualify" ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-red-300">Disqualify Competitor</h2>
            <p className="mt-1 text-sm text-text-medium">
              Disqualify <span className="font-bold text-text-high">{activeModal.attempt.player_name}</span> from this tournament?
            </p>
            <form onSubmit={handleDisqualify} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                Disqualification Reason (Mandatory Audit)
                <textarea
                  name="reason"
                  rows={3}
                  required
                  placeholder="e.g. Verified multi-tab cheating infraction..."
                  className="rounded-lg border border-outline-variant/30 bg-surface-low p-2.5 text-sm text-text-high"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-10 rounded-lg border border-outline-variant/30 px-4 text-xs font-bold text-text-medium hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="min-h-10 rounded-lg bg-red-400 px-4 text-xs font-bold text-background hover:bg-red-300 disabled:opacity-50"
                >
                  {pending ? "Disqualifying..." : "Confirm Disqualification"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Force Close Modal */}
      {activeModal?.type === "forceClose" ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md">
          <div className="glass-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-amber-300">Emergency Force Close Tournament</h2>
            <p className="mt-1 text-sm text-text-medium">
              This will immediately close the tournament and expire all in-progress attempts.
            </p>
            <form onSubmit={handleForceClose} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                Reason for Emergency Close
                <textarea
                  name="reason"
                  rows={3}
                  required
                  placeholder="e.g. Schedule ended early by administrator agreement..."
                  className="rounded-lg border border-outline-variant/30 bg-surface-low p-2.5 text-sm text-text-high"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-10 rounded-lg border border-outline-variant/30 px-4 text-xs font-bold text-text-medium hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="min-h-10 rounded-lg bg-amber-400 px-4 text-xs font-bold text-amber-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {pending ? "Closing..." : "Confirm Force Close"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
