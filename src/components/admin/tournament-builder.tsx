"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { MaterialIcon } from "@/components/material-icon";

type Season = { id: string; name: string; season_number: number };

function formatForDatetimeLocal(date: Date) {
  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function toIso(value: FormDataEntryValue | null, fallbackDate: Date) {
  if (!value) return fallbackDate.toISOString();
  const d = new Date(String(value));
  if (isNaN(d.getTime())) return fallbackDate.toISOString();
  return d.toISOString();
}

function toSlug(value: string) {
  const clean = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return clean || `tournament-${Date.now()}`;
}

export function TournamentBuilder() {
  const router = useRouter();
  const [timer, setTimer] = useState(15);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");

  // Default dates
  const now = new Date();
  const defaultOpens = new Date(now.getTime() + 5 * 60 * 1000); // 5 mins from now
  const defaultLatestStart = new Date(now.getTime() + 60 * 60 * 1000); // +1 hour
  const defaultCloses = new Date(now.getTime() + 120 * 60 * 1000); // +2 hours
  const defaultRelease = new Date(now.getTime() + 120 * 60 * 1000); // +2 hours

  useEffect(() => {
    let active = true;
    fetch("/api/admin/tournaments")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load seasons.");
        return response.json() as Promise<{ seasons?: Season[] }>;
      })
      .then((payload) => {
        if (active) {
          const list = payload.seasons && payload.seasons.length > 0
            ? payload.seasons
            : [{ id: "10000000-0000-4000-8000-000000000001", name: "Season 1: The Inaugural Cup", season_number: 1 }];
          setSeasons(list);
        }
      })
      .catch(() => {
        if (active) {
          setSeasons([{ id: "10000000-0000-4000-8000-000000000001", name: "Season 1: The Inaugural Cup", season_number: 1 }]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus("saving");
    setMessage("");

    try {
      const name = String(form.get("name") ?? "").trim();
      if (!name) throw new Error("Please provide a tournament title");

      const seasonId = String(form.get("seasonId") || (seasons[0]?.id ?? ""));
      if (!seasonId) throw new Error("Please select a season");

      const opensAt = toIso(form.get("opensAt"), defaultOpens);
      const latestStartAt = toIso(form.get("latestStartAt"), defaultLatestStart);
      const closesAt = toIso(form.get("closesAt"), defaultCloses);
      const resultsReleaseAt = toIso(form.get("resultsReleaseAt"), defaultRelease);
      const attemptMinutes = Number(form.get("attemptMinutes")) || 15;
      const questionCount = Number(form.get("questionCount")) || 5;

      const response = await fetch("/api/admin/tournaments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          seasonId,
          name,
          slug: toSlug(name),
          opensAt,
          latestStartAt,
          closesAt,
          resultsReleaseAt,
          attemptDurationSeconds: attemptMinutes * 60,
          questionCount,
        }),
      });

      const payload = (await response.json()) as { tournamentId?: string; error?: string; message?: string };
      if (!response.ok || !payload.tournamentId) {
        throw new Error(payload.error || payload.message || "Tournament could not be created.");
      }

      setStatus("saved");
      setMessage("Tournament draft created! Redirecting to blueprint builder...");
      router.push(`/admin/tournaments/${payload.tournamentId}/blueprint`);
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Tournament could not be created.");
    }
  }

  const inputClass =
    "min-h-12 w-full rounded-lg border border-outline-variant/40 bg-surface-container/70 px-4 text-on-surface shadow-inner [color-scheme:dark] placeholder:text-outline focus:border-primary/60";

  return (
    <form onSubmit={submit} className="ambient-page relative isolate mx-auto flex w-full max-w-5xl flex-col gap-7 px-4 py-6 sm:px-8">
      <div className="relative z-10">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">Admin Control Center</p>
        <h1 className="text-3xl font-bold tracking-tight text-on-surface">Create Tournament</h1>
        <p className="mt-2 text-on-surface-variant">Configure the tournament rules, availability window, and structure.</p>
      </div>

      <section className="relative z-10 flex flex-col gap-4" aria-labelledby="general-heading">
        <h2 id="general-heading" className="flex items-center gap-2 text-xl font-semibold text-primary">
          <MaterialIcon name="settings_suggest" /> General Details
        </h2>
        <div className="glass-card grid gap-4 rounded-xl p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Tournament title
            <input
              name="name"
              required
              minLength={3}
              maxLength={120}
              className={inputClass}
              placeholder="e.g. Winter Championship 2026"
              defaultValue="Weekly Championship Cup"
            />
          </label>
          <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Season
            <select name="seasonId" required className={inputClass}>
              {seasons.map((season) => (
                <option key={season.id} value={season.id}>
                  {season.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="relative z-10 flex flex-col gap-4" aria-labelledby="schedule-heading">
        <h2 id="schedule-heading" className="flex items-center gap-2 text-xl font-semibold text-primary">
          <MaterialIcon name="schedule" /> Schedule &amp; Timing
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="glass-card flex flex-col gap-4 rounded-xl p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Availability Window</h3>
            <DateField
              label="Opening datetime"
              name="opensAt"
              icon="calendar_month"
              defaultValue={formatForDatetimeLocal(defaultOpens)}
              className={inputClass}
            />
            <DateField
              label="Latest start datetime"
              name="latestStartAt"
              icon="timer"
              defaultValue={formatForDatetimeLocal(defaultLatestStart)}
              className={inputClass}
            />
          </div>
          <div className="glass-card flex flex-col gap-4 rounded-xl p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-tertiary">Deadline &amp; Results</h3>
            <DateField
              label="Closing datetime"
              name="closesAt"
              icon="event_busy"
              defaultValue={formatForDatetimeLocal(defaultCloses)}
              className={inputClass}
            />
            <DateField
              label="Results release datetime"
              name="resultsReleaseAt"
              icon="publish"
              defaultValue={formatForDatetimeLocal(defaultRelease)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="relative z-10 flex flex-col gap-4" aria-labelledby="blueprint-heading">
        <h2 id="blueprint-heading" className="flex items-center gap-2 text-xl font-semibold text-primary">
          <MaterialIcon name="architecture" /> Structure &amp; Durations
        </h2>
        <div className="glass-card flex flex-col gap-6 rounded-xl p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              Question count
              <input name="questionCount" required type="number" min={1} max={50} defaultValue={3} className={inputClass} />
            </label>
            <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              Attempt duration (minutes)
              <input name="attemptMinutes" required type="number" min={1} max={240} defaultValue={10} className={inputClass} />
            </label>
          </div>

          <label className="flex flex-col gap-3 border-t border-outline-variant/30 pt-5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            <span className="flex justify-between">
              <span>Question timer (per slot default)</span>
              <output className="text-primary">{timer}s</output>
            </span>
            <span className="flex items-center gap-4">
              <MaterialIcon name="timer" />
              <input
                name="questionTimer"
                aria-label="Question timer in seconds"
                type="range"
                min={5}
                max={60}
                step={5}
                value={timer}
                onChange={(event) => setTimer(Number(event.target.value))}
                className="h-1.5 w-full cursor-pointer accent-primary-container"
              />
              <MaterialIcon name="hourglass_empty" />
            </span>
          </label>
        </div>
      </section>

      {message ? (
        <p
          role="status"
          className={`relative z-10 rounded-lg border p-4 text-sm ${
            status === "saved"
              ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100"
              : "border-red-400/40 bg-red-400/10 text-red-200"
          }`}
        >
          {message}
        </p>
      ) : null}

      <div className="sticky bottom-20 z-20 flex justify-end gap-3 rounded-full border border-outline-variant/25 bg-background/75 p-2 backdrop-blur-xl sm:bottom-4 sm:self-end">
        <button
          type="button"
          onClick={() => router.push("/admin/tournaments")}
          className="min-h-11 cursor-pointer rounded-full px-5 text-xs font-semibold uppercase tracking-wider text-on-surface-variant hover:bg-white/5 hover:text-on-surface"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={status === "saving" || seasons.length === 0}
          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-primary/30 bg-primary/20 px-6 text-xs font-semibold uppercase tracking-wider text-primary transition-colors hover:bg-primary/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {status === "saving" ? "Creating..." : "Create & Configure Blueprint"}
          <MaterialIcon name="rocket_launch" className="text-[19px]" />
        </button>
      </div>
    </form>
  );
}

function DateField({
  label,
  name,
  icon,
  defaultValue,
  className,
}: {
  label: string;
  name: string;
  icon: string;
  defaultValue?: string;
  className: string;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm text-on-surface-variant">
      {label}
      <span className="relative">
        <MaterialIcon
          name={icon}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline"
        />
        <input name={name} required type="datetime-local" defaultValue={defaultValue} className={`${className} pl-10`} />
      </span>
    </label>
  );
}
