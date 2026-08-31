"use client";

import { useEffect, useState } from "react";

import { MaterialIcon } from "@/components/material-icon";
import { downloadCsv } from "@/lib/export/csv";

type QuestionMetric = {
  question_id: string;
  version_id: string;
  question_text: string;
  category_id: string;
  category_name: string;
  equivalence_group_id: string;
  equivalence_group_name: string;
  difficulty: string;
  expected_seconds: number;
  is_active: boolean;
  times_served: number;
  times_answered: number;
  times_correct: number;
  accuracy_percentage: number;
  average_response_ms: number;
  timeout_count: number;
  calibration_flag: "BALANCED" | "TOO_HARD" | "TOO_EASY";
};

type AnalyticsData = {
  summary: {
    total_questions_in_bank: number;
    active_questions_count: number;
    total_times_served: number;
    total_answers_submitted: number;
    total_correct_answers: number;
    overall_accuracy_percentage: number;
  };
  questions: QuestionMetric[];
};

export function QuestionAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/questions/analytics")
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Failed to load analytics" }));
          throw new Error(err.error || "Failed to load analytics");
        }
        return res.json() as Promise<{ analytics: AnalyticsData }>;
      })
      .then((payload) => {
        if (active && payload.analytics) {
          setData(payload.analytics);
        }
      })
      .catch((err: Error) => {
        if (active) setError(err.message || "Failed to load question analytics");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3 text-primary">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="text-xs font-semibold uppercase tracking-wider text-text-medium">Analyzing question pool performance...</span>
        </div>
      </div>
    );
  }

  if (!data || error) {
    return (
      <div className="rounded-xl border border-outline-variant/30 bg-surface-low p-8 text-center text-sm text-text-medium">
        {error || "Question performance analytics will appear once tournaments have been played."}
      </div>
    );
  }

  const { summary, questions } = data;

  const categories = ["ALL", ...Array.from(new Set(questions.map((q) => q.category_name)))];
  const filteredQuestions = categoryFilter === "ALL"
    ? questions
    : questions.filter((q) => q.category_name === categoryFilter);

  function exportAnalytics() {
    const headers = [
      "Question ID",
      "Question Prompt",
      "Category",
      "Equivalence Group",
      "Difficulty",
      "Times Served",
      "Times Answered",
      "Times Correct",
      "Accuracy Percentage",
      "Average Speed (ms)",
      "Timeouts",
      "Calibration Flag",
    ];
    const rows = filteredQuestions.map((q) => [
      q.question_id,
      q.question_text,
      q.category_name,
      q.equivalence_group_name,
      q.difficulty,
      q.times_served,
      q.times_answered,
      q.times_correct,
      `${q.accuracy_percentage}%`,
      q.average_response_ms,
      q.timeout_count,
      q.calibration_flag,
    ]);
    downloadCsv("question-performance-analytics", headers, rows);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Summary KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="glass-card flex flex-col justify-center rounded-xl p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-medium">Active Questions</span>
            <MaterialIcon name="quiz" className="text-[18px] text-primary" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-text-high">
            {summary.active_questions_count} <span className="text-xs font-normal text-text-medium">/ {summary.total_questions_in_bank}</span>
          </span>
        </div>

        <div className="glass-card flex flex-col justify-center rounded-xl p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-medium">Times Served</span>
            <MaterialIcon name="visibility" className="text-[18px] text-primary" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-text-high">{summary.total_times_served}</span>
        </div>

        <div className="glass-card flex flex-col justify-center rounded-xl p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-medium">Answers Submitted</span>
            <MaterialIcon name="assignment_turned_in" className="text-[18px] text-primary" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-text-high">{summary.total_answers_submitted}</span>
        </div>

        <div className="glass-card flex flex-col justify-center rounded-xl p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-medium">Overall Accuracy</span>
            <MaterialIcon name="gps_fixed" className="text-[18px] text-primary" />
          </div>
          <span className="text-2xl font-bold tracking-tight text-primary">{summary.overall_accuracy_percentage}%</span>
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-text-medium">Category:</span>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-3 py-1 text-xs font-bold uppercase tracking-wider transition-colors ${
                categoryFilter === cat
                  ? "bg-primary text-background"
                  : "border border-outline-variant/30 text-text-medium hover:bg-surface-high"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-medium">{filteredQuestions.length} Questions</span>
          <button
            type="button"
            onClick={exportAnalytics}
            className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-low px-3 text-xs font-bold uppercase tracking-wider text-text-medium transition-colors hover:bg-surface-high hover:text-text-high"
          >
            <MaterialIcon name="download" className="text-[16px]" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Performance Analytics Table */}
      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
              <tr>
                <th className="py-3.5 pl-6 pr-3">Question & Equivalence Group</th>
                <th className="px-3 py-3.5 text-center">Difficulty</th>
                <th className="px-3 py-3.5 text-center">Served</th>
                <th className="px-3 py-3.5 text-center">Accuracy</th>
                <th className="px-3 py-3.5 text-center">Avg Speed</th>
                <th className="py-3.5 pl-3 pr-6 text-right">Calibration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {filteredQuestions.map((q) => (
                <tr key={q.question_id} className="transition-colors hover:bg-white/[0.02]">
                  <td className="py-4 pl-6 pr-3 max-w-md">
                    <div className="font-bold text-text-high line-clamp-2">{q.question_text}</div>
                    <div className="mt-0.5 text-xs text-text-medium">
                      {q.category_name} • <span className="font-mono text-primary/80">{q.equivalence_group_name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-4 text-center">
                    <span className="rounded-full bg-surface-container px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-medium">
                      {q.difficulty}
                    </span>
                  </td>
                  <td className="px-3 py-4 text-center font-mono text-xs text-text-high">
                    {q.times_served}
                  </td>
                  <td className="px-3 py-4 text-center">
                    {q.times_answered > 0 ? (
                      <span className={`font-bold ${q.accuracy_percentage >= 75 ? "text-primary" : q.accuracy_percentage <= 35 ? "text-red-400" : "text-text-high"}`}>
                        {q.accuracy_percentage}%
                        <span className="block text-[10px] font-normal text-text-medium">({q.times_correct}/{q.times_answered})</span>
                      </span>
                    ) : (
                      <span className="text-xs text-text-medium">—</span>
                    )}
                  </td>
                  <td className="px-3 py-4 text-center font-mono text-xs text-text-medium">
                    {q.average_response_ms > 0 ? `${(q.average_response_ms / 1000).toFixed(1)}s` : "—"}
                  </td>
                  <td className="py-4 pl-3 pr-6 text-right">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        q.calibration_flag === "BALANCED"
                          ? "bg-primary/15 text-primary border border-primary/30"
                          : q.calibration_flag === "TOO_HARD"
                          ? "bg-red-400/20 text-red-300 border border-red-400/40"
                          : "bg-amber-400/20 text-amber-300 border border-amber-400/40"
                      }`}
                    >
                      {q.calibration_flag}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
