"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Countdown } from "@/components/countdown";
import { MaterialIcon } from "@/components/material-icon";
import { createClient } from "@/lib/supabase/client";

type Lobby = {
  tournament_id: string;
  tournament_name: string;
  season_name: string;
  opens_at: string;
  latest_start_at: string;
  closes_at: string;
  attempt_duration_seconds: number;
  question_count: number;
  server_now: string;
  is_ready: boolean;
  ready_count: number;
  attempt_id: string | null;
  attempt_status: string | null;
};

const lobbyImage = "https://lh3.googleusercontent.com/aida-public/AB6AXuDzqHL0KKf9h_MMG4_UDpmIBrcuOLC_e8bUX3Qhw_pORB5RH93u_u7fVegZMfWJ-f8zHJ5KEnns870uEbeQphucyjbu1F71kaEbo1O90poZEbx3tC1LayBg1IkCeVEllSQHDwytuERm5AW4ZRGTiVj9m0X3e2wcGsjDjDfVDZzNBjCY74KWPt4FdwiHIOFtHpdrdbKLBispMPtxCyGwxRTQuBZkhClejcgTWwch4V_B_vkwKoRAVV7qJ2v15uGAZiWg";

export function LobbyPanel() {
  const router = useRouter();
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/tournament/lobby")
      .then(async (response) => {
        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: "Failed to load lobby" }));
          throw new Error(err.error || "Failed to load lobby");
        }
        return response.json() as Promise<{ lobby: Lobby }>;
      })
      .then((payload) => {
        if (active && payload.lobby) {
          setLobby(payload.lobby);
          setTick(0);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setMessage(err.message || "Could not load tournament lobby. Please sign in.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Supabase Realtime Channel Subscription for live lobby synchronization
  useEffect(() => {
    if (!lobby?.tournament_id) return;
    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`lobby:${lobby.tournament_id}`)
        .on("broadcast", { event: "ready_update" }, (payload) => {
          if (payload?.payload?.readyCount !== undefined) {
            setLobby((current) => (current ? { ...current, ready_count: payload.payload.readyCount } : null));
          }
        })
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    } catch {
      // Non-blocking fallback
    }
  }, [lobby?.tournament_id]);

  const serverTime = useMemo(() => {
    if (!lobby) return 0;
    return Date.parse(lobby.server_now) + tick * 1000;
  }, [lobby, tick]);

  const canStart = Boolean(
    lobby &&
    !lobby.attempt_id &&
    serverTime >= Date.parse(lobby.opens_at) &&
    serverTime <= Date.parse(lobby.latest_start_at),
  );

  async function toggleReady() {
    if (!lobby) return;
    setPending(true);
    setMessage("");
    const ready = !lobby.is_ready;
    try {
      const response = await fetch("/api/tournament/lobby", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: lobby.tournament_id, ready }),
      });
      if (!response.ok) throw new Error("Could not update ready status");
      setLobby((current) => current ? ({
        ...current,
        is_ready: ready,
        ready_count: Math.max(0, current.ready_count + (ready ? 1 : -1)),
      }) : null);
    } catch {
      setMessage("Could not update ready state. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function startTournament() {
    if (!lobby) return;
    if (lobby.attempt_id) {
      router.push(`/tournament/attempt/${lobby.attempt_id}`);
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/tournament/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tournamentId: lobby.tournament_id }),
      });
      const payload = await response.json() as { attempt?: { attempt_id: string }; error?: string };
      if (!response.ok || !payload.attempt) throw new Error(payload.error || "Could not start tournament");
      router.push(`/tournament/attempt/${payload.attempt.attempt_id}`);
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Cannot start tournament. Please check schedule and account status.");
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Loading tournament lobby...</span>
        </div>
      </div>
    );
  }

  if (!lobby) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl border border-outline-variant/30 bg-surface-high text-primary">
          <MaterialIcon name="event_busy" className="text-[32px]" />
        </div>
        <h2 className="text-2xl font-bold text-text-high">No Active Tournament Lobby</h2>
        <p className="text-sm text-text-medium max-w-md">
          {message || "There is no tournament currently open for participation. Check back soon or visit season standings."}
        </p>
        <div className="mt-4 flex gap-3">
          <Link href="/" className="rounded-lg bg-primary px-4 py-2.5 text-xs font-bold text-background uppercase tracking-wider">
            Return Home
          </Link>
          <Link href="/season/standings" className="rounded-lg border border-outline-variant/30 px-4 py-2.5 text-xs font-bold text-text-high uppercase tracking-wider hover:bg-white/5">
            Season Standings
          </Link>
        </div>
      </div>
    );
  }

  const opensTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(lobby.opens_at));
  const latestTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(lobby.latest_start_at));

  return (
    <div className="relative isolate min-h-full">
      <section className="relative h-48 w-full overflow-hidden">
        <Image src={lobbyImage} alt="The Istanbul Mafia Tournament Lobby" fill preload sizes="100vw" className="object-cover opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />
        <div className="absolute bottom-4 right-4 sm:right-8">
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold uppercase tracking-widest text-on-primary shadow-lg">
            The Istanbul Mafia
          </span>
        </div>
      </section>

      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-12 sm:px-8">
        <header className="flex flex-col items-center justify-center pb-2 pt-4 text-center">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 backdrop-blur-md">
            <span className="soft-pulse h-2 w-2 rounded-full bg-primary shadow-[0_0_8px_rgba(197,234,255,0.8)]" />
            <span className="text-xs font-semibold uppercase tracking-widest text-primary">Tournament Lobby</span>
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">{lobby.season_name}: {lobby.tournament_name}</h1>
          <p className="mt-2 max-w-sm text-base leading-7 text-on-surface-variant">Gathering competitors. The arena awaits.</p>
        </header>

        <section className="relative overflow-hidden rounded-2xl border border-border bg-surface-low/45 p-6 shadow-lg backdrop-blur-xl">
          <div className="pointer-events-none absolute -right-24 -top-24 h-48 w-48 rounded-full bg-primary/20 blur-[64px]" />
          <div className="relative z-10 flex flex-col items-center">
            <span className="mb-3 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              {serverTime < Date.parse(lobby.opens_at) ? "Tournament opens in" : "Tournament is open"}
            </span>
            <Countdown target={lobby.opens_at} serverNow={lobby.server_now} />
            <div className="my-5 h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
            <button
              type="button"
              onClick={toggleReady}
              disabled={pending}
              className="mb-4 flex min-h-14 w-full cursor-pointer items-center justify-between rounded-lg border border-outline-variant/20 bg-surface-highest/50 px-4 py-3 text-left backdrop-blur-md transition-colors hover:bg-surface-highest disabled:cursor-wait disabled:opacity-60"
            >
              <div className="flex items-center gap-3">
                <MaterialIcon name={lobby.is_ready ? "check_circle" : "radio_button_unchecked"} className="text-primary text-[24px]" filled={lobby.is_ready} />
                <div>
                  <span className="block text-sm font-medium text-on-surface">Your Status: {lobby.is_ready ? "Ready" : "Not Ready"}</span>
                  <span className="block text-xs text-on-surface-variant">Click to toggle ready state</span>
                </div>
              </div>
              <span className="rounded bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">
                {lobby.is_ready ? "READY" : "STANDBY"}
              </span>
            </button>
            <p className="px-2 text-center text-xs leading-6 text-on-surface-variant">
              Tournament opens at {opensTime}. You can start your attempt anytime before {latestTime}.
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-medium text-on-surface">Active Lobby Participants</h2>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{lobby.ready_count} Ready</span>
          </div>
          <div className="rounded-xl border border-border bg-surface-low/45 p-4 backdrop-blur-xl flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Lobby Status</span>
            <span className="text-xs text-primary font-bold">Synchronized Server Timing</span>
          </div>
        </section>

        {message ? <p role="alert" className="rounded-lg border border-red-300/25 bg-red-300/10 p-3 text-sm text-red-100">{message}</p> : null}

        <div className="mt-3 flex flex-col gap-3">
          <button
            type="button"
            onClick={startTournament}
            disabled={pending || (!canStart && !lobby.attempt_id)}
            className={`relative flex min-h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border font-bold transition-colors ${
              canStart || lobby.attempt_id
                ? "cursor-pointer border-primary bg-primary text-on-primary shadow-[0_0_20px_rgba(125,211,252,0.35)]"
                : "cursor-not-allowed border-outline-variant/30 bg-surface-highest text-on-surface-variant opacity-55"
            }`}
          >
            <MaterialIcon name={lobby.attempt_id ? "resume" : canStart ? "play_arrow" : "lock"} />
            {pending ? "Verifying..." : lobby.attempt_id ? "Resume Tournament" : "Start Tournament Attempt"}
            {canStart ? <span className="sweep absolute inset-y-0 w-1/3 skew-x-[-20deg] bg-white/20" /> : null}
          </button>
          <span className="text-center text-xs text-on-surface-variant">
            {lobby.attempt_id ? "You have an ongoing attempt in progress" : `Opens at ${opensTime}`}
          </span>
        </div>
      </div>
    </div>
  );
}
