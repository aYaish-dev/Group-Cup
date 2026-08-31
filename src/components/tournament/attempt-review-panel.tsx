"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

type ReviewItem = {
  attempt_id: string;
  tournament_id: string;
  tournament_name: string;
  player_name: string;
  slot_number: number;
  question_text: string;
  category_name: string;
  difficulty: string;
  choice_a: string;
  choice_b: string;
  choice_c: string;
  choice_d: string;
  selected_choice_position: number | null;
  correct_choice_position: number;
  is_correct: boolean;
  answer_state: string;
  response_ms: number;
  time_limit_seconds: number;
  points_awarded: number;
  speed_bonus: number;
  raw_score: number;
  manual_adjustment: number;
  final_score: number;
};

const demoReview: ReviewItem[] = [
  {
    attempt_id: "preview",
    tournament_id: "tourney-1",
    tournament_name: "Season 1: Opening Cup",
    player_name: "Ahmad",
    slot_number: 1,
    question_text: "In which year did the Apollo 11 mission land humans on the Moon?",
    category_name: "History",
    difficulty: "EASY",
    choice_a: "1969",
    choice_b: "1965",
    choice_c: "1971",
    choice_d: "1968",
    selected_choice_position: 1,
    correct_choice_position: 1,
    is_correct: true,
    answer_state: "ANSWERED",
    response_ms: 1800,
    time_limit_seconds: 12,
    points_awarded: 960,
    speed_bonus: 160,
    raw_score: 8450,
    manual_adjustment: 0,
    final_score: 8450,
  },
  {
    attempt_id: "preview",
    tournament_id: "tourney-1",
    tournament_name: "Season 1: Opening Cup",
    player_name: "Ahmad",
    slot_number: 2,
    question_text: "What organelle is known as the powerhouse of the cell?",
    category_name: "Science",
    difficulty: "MEDIUM",
    choice_a: "Nucleus",
    choice_b: "Mitochondrion",
    choice_c: "Ribosome",
    choice_d: "Golgi apparatus",
    selected_choice_position: 2,
    correct_choice_position: 2,
    is_correct: true,
    answer_state: "ANSWERED",
    response_ms: 3200,
    time_limit_seconds: 15,
    points_awarded: 910,
    speed_bonus: 110,
    raw_score: 8450,
    manual_adjustment: 0,
    final_score: 8450,
  },
];

export function AttemptReviewPanel({ attemptId }: { attemptId: string }) {
  const isPreview = attemptId === "preview";
  const [items, setItems] = useState<ReviewItem[]>(demoReview);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isPreview) return;
    let active = true;
    fetch(`/api/tournament/attempts/${attemptId}/review`)
      .then(async (response) => {
        const payload = await response.json() as { review?: ReviewItem[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Review could not be loaded.");
        if (active && payload.review && payload.review.length > 0) {
          setItems(payload.review);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Results are locked until official release.");
      });
    return () => {
      active = false;
    };
  }, [attemptId, isPreview]);

  const summary = items[0];
  const correctTotal = items.filter((item) => item.is_correct).length;

  if (error) {
    return (
      <div className="ambient-page relative isolate mx-auto flex min-h-[calc(100svh-9rem)] w-full max-w-lg items-center px-4 py-10">
        <section className="glass-card relative z-10 w-full rounded-2xl p-8 text-center">
          <MaterialIcon name="lock" className="text-[42px] text-amber-300" />
          <h1 className="mt-4 text-2xl font-bold">Review Locked</h1>
          <p className="mt-2 text-sm leading-6 text-on-surface-variant">{error}</p>
          <Link href="/tournament/standings" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-primary px-6 font-bold text-on-primary">
            View Standings
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-8">
      <header className="glass-card relative z-10 flex flex-col gap-4 rounded-2xl p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">{summary?.tournament_name}</span>
          <h1 className="text-2xl font-bold text-on-surface">Attempt Review: {summary?.player_name}</h1>
          <p className="mt-1 text-sm text-on-surface-variant">Question-by-question scoring and timing analysis.</p>
        </div>
        <div className="flex items-center gap-4 rounded-xl border border-primary/20 bg-primary/10 px-5 py-3">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-primary">Score</span>
            <span className="text-2xl font-bold text-text-high">{summary?.final_score?.toLocaleString()}</span>
          </div>
          <div className="h-8 w-px bg-primary/20" />
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-primary">Correct</span>
            <span className="text-xl font-bold text-text-high">{correctTotal}/{items.length}</span>
          </div>
        </div>
      </header>

      <section className="relative z-10 flex flex-col gap-4">
        {items.map((item) => {
          const choices = [item.choice_a, item.choice_b, item.choice_c, item.choice_d];
          return (
            <article key={item.slot_number} className="glass-card overflow-hidden rounded-2xl p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-outline-variant/15 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-highest text-xs font-bold text-primary">
                    {item.slot_number}
                  </span>
                  <span className="text-xs font-semibold text-on-surface-variant">{item.category_name}</span>
                  <span className="rounded border border-outline-variant/30 px-1.5 py-0.5 text-[10px] font-semibold text-outline">
                    {item.difficulty}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-on-surface-variant">{(item.response_ms / 1000).toFixed(2)}s / {item.time_limit_seconds}s</span>
                  <span className={`font-bold ${item.is_correct ? "text-emerald-300" : "text-red-300"}`}>
                    {item.is_correct ? `+${item.points_awarded} pts` : "0 pts"}
                  </span>
                </div>
              </div>

              <h2 className="text-base font-semibold text-on-surface sm:text-lg">{item.question_text}</h2>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {choices.map((choice, idx) => {
                  const pos = idx + 1;
                  const isUserSelected = item.selected_choice_position === pos;
                  const isCorrectChoice = item.correct_choice_position === pos;

                  let style = "border-outline-variant/20 bg-surface-container/50 text-on-surface-variant";
                  if (isCorrectChoice) {
                    style = "border-emerald-400/50 bg-emerald-400/15 text-emerald-100 font-semibold";
                  } else if (isUserSelected && !isCorrectChoice) {
                    style = "border-red-400/50 bg-red-400/15 text-red-200";
                  }

                  return (
                    <div key={pos} className={`flex items-center justify-between rounded-xl border p-3 text-sm ${style}`}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface-highest/60 text-xs font-bold">
                          {["A", "B", "C", "D"][idx]}
                        </span>
                        <span>{choice}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs">
                        {isUserSelected ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Your pick</span> : null}
                        {isCorrectChoice ? <MaterialIcon name="check_circle" className="text-[18px] text-emerald-300" /> : isUserSelected ? <MaterialIcon name="cancel" className="text-[18px] text-red-300" /> : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {item.is_correct && item.speed_bonus > 0 ? (
                <div className="mt-3 flex items-center gap-2 text-xs text-emerald-300/80">
                  <MaterialIcon name="bolt" className="text-[16px]" />
                  <span>Speed bonus earned: +{item.speed_bonus} pts</span>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>
    </div>
  );
}
