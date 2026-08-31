"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

type CurrentQuestion = {
  attempt_id: string;
  tournament_name: string;
  slot_number: number;
  question_count: number;
  category_name: string;
  question_text: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  question_started_at: string;
  time_limit_seconds: number;
  attempt_expires_at: string;
  server_now: string;
};

function previewQuestion(): CurrentQuestion {
  const now = Date.now();
  return {
    attempt_id: "preview",
    tournament_name: "Opening Cup",
    slot_number: 7,
    question_count: 25,
    category_name: "Technology",
    question_text: "Which of the following sorting algorithms has the best average-case time complexity?",
    choice_a: "Bubble Sort",
    choice_b: "Insertion Sort",
    choice_c: "Merge Sort",
    choice_d: "Selection Sort",
    question_started_at: new Date(now).toISOString(),
    time_limit_seconds: 12,
    attempt_expires_at: new Date(now + 30 * 60 * 1000).toISOString(),
    server_now: new Date(now).toISOString(),
  };
}

function remainingSeconds(question: CurrentQuestion) {
  const serverOffset = Date.parse(question.server_now) - Date.now();
  const deadline = Math.min(
    Date.parse(question.question_started_at) + question.time_limit_seconds * 1000,
    Date.parse(question.attempt_expires_at),
  );
  return Math.max(0, Math.ceil((deadline - (Date.now() + serverOffset)) / 1000));
}

export function Gameplay({ attemptId }: { attemptId: string }) {
  const isPreview = attemptId === "preview";
  const [question, setQuestion] = useState<CurrentQuestion | null>(isPreview ? previewQuestion() : null);
  const [secondsLeft, setSecondsLeft] = useState(isPreview ? 12 : 0);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(!isPreview);
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const submissionLock = useRef(false);

  const loadQuestion = useCallback(async () => {
    if (isPreview) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/tournament/attempts/${attemptId}/question`, { cache: "no-store" });
      const payload = await response.json() as { complete?: boolean; question?: CurrentQuestion; error?: string };
      if (!response.ok) throw new Error(payload.error);
      if (payload.complete || !payload.question) {
        setQuestion(null);
        setComplete(true);
        return;
      }
      setQuestion(payload.question);
      setSecondsLeft(remainingSeconds(payload.question));
      setSelected(null);
    } catch {
      setError("Your current question could not be loaded. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [attemptId, isPreview]);

  const submitAnswer = useCallback(async (choicePosition: number | null) => {
    if (!question || submissionLock.current) return;
    submissionLock.current = true;
    setSubmitting(true);
    setSelected(choicePosition);
    setError("");

    if (isPreview) {
      window.setTimeout(() => {
        setComplete(true);
        setQuestion(null);
        setSubmitting(false);
        submissionLock.current = false;
      }, 700);
      return;
    }

    try {
      const response = await fetch(`/api/tournament/attempts/${attemptId}/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slotNumber: question.slot_number, choicePosition }),
      });
      const payload = await response.json() as { submission?: { attempt_status: string }; error?: string };
      if (!response.ok || !payload.submission) throw new Error(payload.error);
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      if (payload.submission.attempt_status !== "IN_PROGRESS") {
        setComplete(true);
        setQuestion(null);
      } else {
        await loadQuestion();
      }
    } catch {
      setError("Your answer could not be confirmed. Retry—the server will reject any duplicate submission.");
    } finally {
      setSubmitting(false);
      submissionLock.current = false;
    }
  }, [attemptId, isPreview, loadQuestion, question]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadQuestion(), 0);
    return () => window.clearTimeout(timer);
  }, [loadQuestion]);

  useEffect(() => {
    if (!question || submitting) return;
    const update = () => setSecondsLeft(remainingSeconds(question));
    update();
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [question, submitting]);

  useEffect(() => {
    if (!question || secondsLeft !== 0 || submitting) return;
    const timer = window.setTimeout(() => void submitAnswer(null), 0);
    return () => window.clearTimeout(timer);
  }, [question, secondsLeft, submitAnswer, submitting]);

  const sendTelemetry = useCallback((eventType: string, metadata: Record<string, unknown> = {}) => {
    if (!attemptId) return;
    fetch(`/api/tournament/attempts/${encodeURIComponent(attemptId)}/telemetry`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventType,
        slotNumber: question?.slot_number,
        metadata: {
          ...metadata,
          timestamp: new Date().toISOString(),
        },
      }),
    }).catch(() => {
      // Non-blocking telemetry
    });
  }, [attemptId, question?.slot_number]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        sendTelemetry("VISIBILITY_HIDDEN", { reason: "tab_hidden_or_minimized" });
      }
    };
    const handleBlur = () => {
      sendTelemetry("WINDOW_BLUR", { reason: "window_focus_lost" });
    };
    const prevent = (event: Event) => {
      event.preventDefault();
      sendTelemetry("COPY_PASTE_ATTEMPT", { type: event.type });
    };
    const preventShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && ["c", "x", "u", "s", "p"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        sendTelemetry("DEVTOOLS_OPENED", { key: event.key });
      }
      if (event.key === "F12") {
        event.preventDefault();
        sendTelemetry("DEVTOOLS_OPENED", { key: "F12" });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("copy", prevent);
    document.addEventListener("cut", prevent);
    document.addEventListener("contextmenu", prevent);
    document.addEventListener("dragstart", prevent);
    document.addEventListener("keydown", preventShortcut);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("copy", prevent);
      document.removeEventListener("cut", prevent);
      document.removeEventListener("contextmenu", prevent);
      document.removeEventListener("dragstart", prevent);
      document.removeEventListener("keydown", preventShortcut);
    };
  }, [sendTelemetry]);

  if (complete) return <CompletionState />;

  return (
    <div className="min-h-svh select-none overflow-x-hidden bg-background text-on-surface">
      <header className="safe-top border-b border-outline-variant/20 bg-surface/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-4 sm:px-8">
          <span className="text-2xl font-bold uppercase tracking-[-0.05em] text-primary">Group Cup</span>
          <span className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary"><MaterialIcon name="shield_lock" className="text-[18px]" />Tournament mode</span>
        </div>
      </header>

      <main className="relative isolate mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-3xl flex-col overflow-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-8">
        <div className="pointer-events-none absolute left-[-10rem] top-20 -z-10 h-80 w-80 rounded-full bg-primary/10 blur-[100px]" />
        {question ? (
          <div className="mb-6 flex w-full gap-1" aria-label={`Question ${question.slot_number} of ${question.question_count}`}>
            {Array.from({ length: question.question_count }, (_, index) => <span key={index} className={`h-1 flex-1 rounded-full ${index + 1 < question.slot_number ? "bg-primary/40" : index + 1 === question.slot_number ? "bg-primary shadow-[0_0_8px_rgba(125,211,252,0.55)]" : "bg-surface-highest"}`} />)}
          </div>
        ) : null}

        {loading ? <LoadingState /> : error && !question ? <ErrorState message={error} retry={loadQuestion} /> : question ? (
          <div className="flex flex-1 flex-col">
            <div className="mb-6 flex items-center justify-between gap-3">
              <div><span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-tertiary">Round · {question.category_name}</span><span className="mt-1 block text-lg font-semibold text-primary">{String(question.slot_number).padStart(2, "0")}<span className="text-on-surface-variant/50">/{String(question.question_count).padStart(2, "0")}</span></span></div>
              <div className="flex items-center gap-2 rounded-full border border-outline-variant/30 bg-surface-container/70 px-3 py-2 backdrop-blur-xl"><MaterialIcon name="timer" className={`text-[19px] ${secondsLeft <= 5 ? "text-red-300" : "text-primary"}`} /><span className={`font-mono text-lg font-bold tabular-nums tracking-wider ${secondsLeft <= 5 ? "text-red-300" : "text-primary"}`}>00:{String(secondsLeft).padStart(2, "0")}</span></div>
            </div>

            <section className="glass-card relative mb-8 overflow-hidden rounded-xl p-6"><span className="absolute inset-y-0 left-0 w-1 bg-primary/50" /><p className="text-xl font-medium leading-relaxed text-on-surface sm:text-2xl">{question.question_text}</p></section>

            <div className="flex flex-col gap-3" role="group" aria-label="Answer choices">
              {[question.choice_a, question.choice_b, question.choice_c, question.choice_d].map((choice, index) => {
                const position = index + 1;
                const isSelected = selected === position;
                return <button key={position} type="button" disabled={submitting} onClick={() => submitAnswer(position)} className={`glass-card group flex min-h-16 w-full cursor-pointer items-center gap-4 rounded-xl p-4 text-left transition-[background-color,border-color,opacity] duration-200 active:bg-primary/15 disabled:cursor-wait ${isSelected ? "border-primary/60 bg-primary/20 shadow-[0_0_20px_rgba(125,211,252,0.14)]" : submitting ? "opacity-45" : "hover:border-primary/35 hover:bg-surface-highest/60"}`}><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-semibold ${isSelected ? "border-primary bg-primary text-on-primary" : "border-primary/20 bg-surface-highest/80 text-primary"}`}>{["A", "B", "C", "D"][index]}</span><span className="flex-1 text-base text-on-surface sm:text-lg">{choice}</span></button>;
              })}
            </div>

            <div className="min-h-20 pt-5" aria-live="polite">
              {submitting ? <div className="mx-auto flex w-fit items-center gap-2 rounded-full border border-primary/30 bg-primary/15 px-6 py-2 text-sm font-semibold tracking-wide text-primary"><MaterialIcon name="sync" className="animate-spin text-[19px]" />ANSWER SUBMITTED · VERIFYING</div> : null}
              {error ? <div className="flex flex-col items-center gap-3 rounded-xl border border-red-300/25 bg-red-300/10 p-4 text-center text-sm text-red-100"><span>{error}</span><button type="button" onClick={() => submitAnswer(selected)} className="min-h-11 cursor-pointer rounded-lg border border-red-200/30 px-5 font-semibold hover:bg-red-200/10">Retry submission</button></div> : null}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

function LoadingState() {
  return <div className="flex flex-1 flex-col gap-5" aria-label="Loading current question"><div className="h-10 w-40 animate-pulse rounded-lg bg-surface-highest" /><div className="h-36 animate-pulse rounded-xl bg-surface-container" />{[1, 2, 3, 4].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-surface-container" />)}</div>;
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return <div className="glass-card my-auto rounded-2xl p-7 text-center"><MaterialIcon name="cloud_off" className="text-[36px] text-red-200" /><h1 className="mt-4 text-xl font-bold">Question unavailable</h1><p role="alert" className="mt-2 text-sm leading-6 text-on-surface-variant">{message}</p><button type="button" onClick={retry} className="mt-5 min-h-11 cursor-pointer rounded-lg bg-primary px-6 font-bold text-on-primary">Try again</button></div>;
}

function CompletionState() {
  return (
    <div className="ambient-page relative isolate grid min-h-svh place-items-center bg-background px-4">
      <section className="glass-card relative z-10 w-full max-w-md rounded-2xl p-8 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-primary/30 bg-primary/10 text-primary">
          <MaterialIcon name="task_alt" className="text-[34px]" filled />
        </span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-primary">Tournament completed</p>
        <h1 className="mt-2 text-2xl font-bold">Answers securely submitted</h1>
        <p className="mt-3 text-sm leading-7 text-on-surface-variant">Scores and correct answers remain locked until the official results release.</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link href="/tournament/standings" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-on-primary shadow-[0_0_15px_rgba(125,211,252,0.3)]">
            View Standings
          </Link>
          <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-outline-variant/30 px-5 py-3 font-semibold text-on-surface-variant hover:bg-white/5">
            Return home
          </Link>
        </div>
      </section>
    </div>
  );
}
