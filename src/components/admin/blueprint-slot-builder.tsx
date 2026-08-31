"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

type EquivalenceGroup = {
  id: string;
  name: string;
  category_id: string;
  category_name: string;
  active_questions_count: number;
  is_usable_depth: boolean;
};

type Category = {
  id: string;
  name: string;
  slug: string;
};

type SlotConfig = {
  slot_number: number;
  equivalence_group_id: string;
  equivalence_group_name?: string;
  category_id?: string;
  category_name?: string;
  time_limit_seconds: number;
  active_questions_count?: number;
  is_valid_depth?: boolean;
  dominant_difficulty?: string;
};

type BlueprintPayload = {
  tournament: {
    id: string;
    name: string;
    slug: string;
    season_id: string;
    season_name: string;
    question_count: number;
    attempt_duration_seconds: number;
    opens_at: string;
    latest_start_at: string;
    closes_at: string;
    results_release_at: string;
    is_published: boolean;
    published_at: string | null;
  };
  slots: SlotConfig[];
  taxonomy: {
    categories: Category[];
    equivalence_groups: EquivalenceGroup[];
  };
  validation: {
    is_complete: boolean;
    can_publish: boolean;
    missing_slots_count: number;
    insufficient_depth_count: number;
  };
};

export function BlueprintSlotBuilder({ tournamentId }: { tournamentId: string }) {
  const [data, setData] = useState<BlueprintPayload | null>(null);
  const [slots, setSlots] = useState<SlotConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchBlueprint = useCallback(() => {
    fetch(`/api/admin/tournaments/${encodeURIComponent(tournamentId)}/blueprint`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load tournament blueprint");
        return res.json() as Promise<{ blueprint: BlueprintPayload }>;
      })
      .then((payload) => {
        if (payload.blueprint) {
          setData(payload.blueprint);
          // Initialize slots array for tournament question count
          const count = payload.blueprint.tournament.question_count;
          const existingMap = new Map(payload.blueprint.slots.map((s) => [s.slot_number, s]));
          const initialized: SlotConfig[] = [];
          for (let i = 1; i <= count; i++) {
            const existing = existingMap.get(i);
            if (existing) {
              initialized.push(existing);
            } else {
              initialized.push({
                slot_number: i,
                equivalence_group_id: "",
                time_limit_seconds: 15,
              });
            }
          }
          setSlots(initialized);
        }
      })
      .catch((err: Error) => {
        setMessage({ type: "error", text: err.message });
      })
      .finally(() => {
        setLoading(false);
      });
  }, [tournamentId]);

  useEffect(() => {
    fetchBlueprint();
  }, [fetchBlueprint]);

  function updateSlotGroup(slotNumber: number, groupId: string) {
    if (!data) return;
    const group = data.taxonomy.equivalence_groups.find((g) => g.id === groupId);
    setSlots((current) =>
      current.map((s) =>
        s.slot_number === slotNumber
          ? {
              ...s,
              equivalence_group_id: groupId,
              equivalence_group_name: group?.name,
              category_id: group?.category_id,
              category_name: group?.category_name,
              active_questions_count: group?.active_questions_count,
              is_valid_depth: group?.is_usable_depth,
            }
          : s,
      ),
    );
  }

  function updateSlotTime(slotNumber: number, seconds: number) {
    setSlots((current) =>
      current.map((s) =>
        s.slot_number === slotNumber
          ? { ...s, time_limit_seconds: Math.max(3, Math.min(300, seconds)) }
          : s,
      ),
    );
  }

  async function saveBlueprint() {
    setSaving(true);
    setMessage(null);

    // Validate all slots configured
    const unassigned = slots.filter((s) => !s.equivalence_group_id);
    if (unassigned.length > 0) {
      setMessage({
        type: "error",
        text: `Please assign an equivalence group to Slot ${unassigned.map((s) => s.slot_number).join(", ")}.`,
      });
      setSaving(false);
      return;
    }

    try {
      const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(tournamentId)}/blueprint`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slots: slots.map((s) => ({
            slotNumber: s.slot_number,
            equivalenceGroupId: s.equivalence_group_id,
            timeLimitSeconds: s.time_limit_seconds,
          })),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to save blueprint");
      setMessage({ type: "success", text: "Tournament blueprint configuration saved successfully!" });
      fetchBlueprint();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to save blueprint" });
    } finally {
      setSaving(false);
    }
  }

  async function publishTournament() {
    setPublishing(true);
    setMessage(null);

    try {
      const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(tournamentId)}/publish`, {
        method: "POST",
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || "Failed to publish tournament");
      setMessage({ type: "success", text: "Tournament is now officially PUBLISHED and ready for competitors!" });
      fetchBlueprint();
    } catch (err: unknown) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Failed to publish tournament" });
    } finally {
      setPublishing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Loading blueprint builder...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl border border-outline-variant/30 bg-surface-high text-primary">
          <MaterialIcon name="error_outline" className="text-[32px]" />
        </div>
        <h2 className="text-2xl font-bold text-text-high">Tournament Not Found</h2>
        <p className="text-sm text-text-medium">
          {message?.text || "The requested tournament blueprint could not be found."}
        </p>
        <Link href="/admin/tournaments/new" className="mt-4 rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-background uppercase tracking-wider">
          Create Tournament
        </Link>
      </div>
    );
  }

  const { tournament, taxonomy, validation } = data;
  const isPublished = tournament.is_published;

  // Calculate health stats
  const totalSlots = tournament.question_count;
  const assignedSlots = slots.filter((s) => Boolean(s.equivalence_group_id)).length;
  const healthySlots = slots.filter((s) => (s.active_questions_count ?? 0) >= 2).length;
  const deficientSlots = slots.filter((s) => s.equivalence_group_id && (s.active_questions_count ?? 0) < 2).length;

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8">
      {/* Header */}
      <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">{tournament.season_name}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${isPublished ? "bg-primary/20 text-primary border border-primary/40" : "bg-amber-400/20 text-amber-300 border border-amber-400/40"}`}>
              {isPublished ? "PUBLISHED" : "DRAFT"}
            </span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-text-high">{tournament.name} — Blueprint Builder</h1>
          <p className="mt-1 text-sm text-text-medium">
            Configure slot-by-slot equivalence groups, question pool depth ($\ge 2$ questions), and per-question timers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={`/admin/tournaments/${tournament.id}/console`}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-outline-variant/30 px-4 text-xs font-bold uppercase tracking-wider text-text-medium hover:bg-surface-high hover:text-text-high"
          >
            <MaterialIcon name="admin_panel_settings" className="text-[18px]" />
            Dispute Console
          </Link>
          {!isPublished ? (
            <>
              <button
                type="button"
                onClick={saveBlueprint}
                disabled={saving || publishing}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-4 text-xs font-bold uppercase tracking-wider text-primary hover:bg-primary/20 disabled:opacity-50"
              >
                <MaterialIcon name="save" className="text-[18px]" />
                {saving ? "Saving..." : "Save Blueprint"}
              </button>
              <button
                type="button"
                onClick={publishTournament}
                disabled={saving || publishing || !validation.can_publish}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl px-5 text-xs font-bold uppercase tracking-wider transition-transform ${
                  validation.can_publish
                    ? "cursor-pointer bg-primary text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] hover:-translate-y-0.5"
                    : "cursor-not-allowed bg-surface-container text-text-medium opacity-50"
                }`}
              >
                <MaterialIcon name="publish" className="text-[18px]" />
                {publishing ? "Publishing..." : "Publish Tournament"}
              </button>
            </>
          ) : (
            <span className="flex min-h-11 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/15 px-4 text-xs font-bold uppercase tracking-wider text-primary">
              <MaterialIcon name="check_circle" className="text-[18px]" filled />
              Tournament Live
            </span>
          )}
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

      {/* Blueprint Health & Validation Summary */}
      <section className="glass-card relative z-10 grid grid-cols-2 gap-4 rounded-2xl p-5 sm:grid-cols-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Total Slots</span>
          <p className="mt-1 text-2xl font-black text-text-high">{totalSlots}</p>
          <p className="text-xs text-text-medium">Required for full tournament</p>
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Assigned Slots</span>
          <p className={`mt-1 text-2xl font-black ${assignedSlots === totalSlots ? "text-primary" : "text-amber-400"}`}>
            {assignedSlots} / {totalSlots}
          </p>
          <p className="text-xs text-text-medium">{totalSlots - assignedSlots} unassigned</p>
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Healthy Pools ($\ge 2$ Questions)</span>
          <p className={`mt-1 text-2xl font-black ${healthySlots === totalSlots ? "text-primary" : "text-amber-400"}`}>
            {healthySlots} / {totalSlots}
          </p>
          <p className="text-xs text-text-medium">Ensures cheat-resistant rotation</p>
        </div>
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Publishing Readiness</span>
          <p className={`mt-1 text-2xl font-black ${validation.can_publish ? "text-primary" : "text-red-400"}`}>
            {validation.can_publish ? "READY" : isPublished ? "LIVE" : "BLOCKED"}
          </p>
          <p className="text-xs text-text-medium">
            {validation.can_publish
              ? "All requirements met"
              : isPublished
              ? "Already published"
              : deficientSlots > 0
              ? `${deficientSlots} slots lack 2 active questions`
              : `${totalSlots - assignedSlots} slots need assignment`}
          </p>
        </div>
      </section>

      {/* Slots Builder Grid */}
      <section className="relative z-10 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MaterialIcon name="view_timeline" className="text-[22px] text-primary" />
            <h2 className="text-xl font-bold tracking-tight text-text-high">Question Slots (1 to {totalSlots})</h2>
          </div>
          <span className="text-xs text-text-medium">
            Each competitor receives a random variant from each slot&apos;s equivalence pool.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {slots.map((slot) => {
            const selectedGroup = taxonomy.equivalence_groups.find((g) => g.id === slot.equivalence_group_id);
            const activeQuestions = selectedGroup?.active_questions_count ?? slot.active_questions_count ?? 0;
            const isHealthy = activeQuestions >= 2;

            return (
              <div
                key={slot.slot_number}
                className={`glass-card flex flex-col gap-4 rounded-2xl border p-5 transition-all sm:flex-row sm:items-center sm:justify-between ${
                  !slot.equivalence_group_id
                    ? "border-outline-variant/30 bg-surface-low"
                    : isHealthy
                    ? "border-primary/30 bg-surface-high/60 shadow-[0_0_15px_rgba(125,211,252,0.06)]"
                    : "border-red-400/40 bg-red-950/20"
                }`}
              >
                {/* Slot Badge & Basic Info */}
                <div className="flex items-center gap-4">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-primary/40 bg-surface-high font-mono text-lg font-black text-primary">
                    #{slot.slot_number}
                  </div>
                  <div>
                    <h3 className="font-bold text-text-high">
                      Slot {slot.slot_number}
                      {slot.category_name ? <span className="ml-2 text-xs font-normal text-text-medium">({slot.category_name})</span> : null}
                    </h3>
                    <p className="text-xs text-text-medium">
                      {slot.equivalence_group_name || "Select equivalence group from question bank"}
                    </p>
                  </div>
                </div>

                {/* Group Selector */}
                <div className="flex flex-1 flex-col gap-1 sm:max-w-md">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-medium">
                    Assigned Equivalence Group
                  </label>
                  <select
                    disabled={isPublished}
                    value={slot.equivalence_group_id}
                    onChange={(e) => updateSlotGroup(slot.slot_number, e.target.value)}
                    className="min-h-11 rounded-lg border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high focus:border-primary disabled:opacity-70"
                  >
                    <option value="">-- Choose Equivalence Group --</option>
                    {taxonomy.categories.map((cat) => {
                      const groupsInCat = taxonomy.equivalence_groups.filter((g) => g.category_id === cat.id);
                      if (groupsInCat.length === 0) return null;
                      return (
                        <optgroup key={cat.id} label={cat.name}>
                          {groupsInCat.map((group) => (
                            <option key={group.id} value={group.id}>
                              {group.name} ({group.active_questions_count} active questions)
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>

                {/* Per-Slot Timer Slider */}
                <div className="flex flex-col gap-1 sm:w-44">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-text-medium">
                      Time Limit
                    </label>
                    <span className="font-mono text-xs font-bold text-primary">{slot.time_limit_seconds}s</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    step={5}
                    disabled={isPublished}
                    value={slot.time_limit_seconds}
                    onChange={(e) => updateSlotTime(slot.slot_number, Number(e.target.value))}
                    className="accent-primary cursor-pointer disabled:opacity-50"
                  />
                  <div className="flex justify-between text-[9px] text-text-medium">
                    <span>5s</span>
                    <span>30s</span>
                    <span>60s</span>
                  </div>
                </div>

                {/* Pool Health Indicator */}
                <div className="sm:w-44 sm:text-right">
                  {slot.equivalence_group_id ? (
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          isHealthy
                            ? "bg-primary/20 text-primary border border-primary/40"
                            : "bg-red-400/20 text-red-300 border border-red-400/40"
                        }`}
                      >
                        <MaterialIcon name={isHealthy ? "check_circle" : "warning"} className="text-[13px]" />
                        {isHealthy ? "Pool Healthy" : "Need ≥2 Questions"}
                      </span>
                      <span className="text-[11px] text-text-medium">
                        {activeQuestions} active {activeQuestions === 1 ? "variant" : "variants"}
                      </span>
                    </div>
                  ) : (
                    <span className="inline-block rounded-full bg-surface-container px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-medium">
                      Unassigned
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
