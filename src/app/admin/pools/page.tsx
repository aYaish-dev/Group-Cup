"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type EquivalenceGroup = {
  id: string;
  code: string;
  name: string;
  category_name: string;
  difficulty: "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";
  active_questions_count: number;
};

export default function AdminPoolsPage() {
  const [groups, setGroups] = useState<EquivalenceGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/question-taxonomy").then((r) => (r.ok ? r.json() : { categories: [], groups: [] })),
      fetch("/api/admin/questions").then((r) => (r.ok ? r.json() : { questions: [] })),
    ])
      .then(([taxonomy, questionsRes]) => {
        if (!active) return;
        const questions = questionsRes.questions || [];
        const rawGroups = taxonomy.groups || [];
        const categories = taxonomy.categories || [];

        const enriched = rawGroups.map((g: { id: string; code: string; name: string; categoryId: string; difficulty: "EASY" | "MEDIUM" | "HARD" | "VERY_HARD" }) => {
          const cat = categories.find((c: { id: string; name: string }) => c.id === g.categoryId);
          const count = questions.filter((q: { equivalence_group_id: string }) => q.equivalence_group_id === g.id).length;
          return {
            id: g.id,
            code: g.code,
            name: g.name,
            category_name: cat ? cat.name : "General",
            difficulty: g.difficulty,
            active_questions_count: count,
          };
        });

        setGroups(enriched);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Equivalence Pool Manager
              </span>
              <span className="text-xs text-text-medium">• Anti-Cheat Pool Health</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Equivalence Pools</h1>
            <p className="mt-1 text-sm text-text-medium">
              Every tournament slot draws from an equivalence group. Pools must contain $\ge 2$ active questions for cheat-resistant rotation.
            </p>
          </div>

          <Link
            href="/admin/questions"
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] transition-transform hover:-translate-y-0.5"
          >
            <MaterialIcon name="add" className="text-[18px]" />
            Add Question to Pool
          </Link>
        </header>

        {/* Pool Table */}
        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Pool Code & Name</th>
                  <th className="px-3 py-3.5 text-center">Category</th>
                  <th className="px-3 py-3.5 text-center">Difficulty</th>
                  <th className="px-3 py-3.5 text-center">Active Pool Depth</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Health Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      Loading equivalence pools...
                    </td>
                  </tr>
                ) : groups.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      No equivalence groups configured.
                    </td>
                  </tr>
                ) : (
                  groups.map((g) => {
                    const isHealthy = g.active_questions_count >= 2;
                    return (
                      <tr key={g.id} className="transition-colors hover:bg-white/[0.02]">
                        <td className="py-4 pl-6 pr-3">
                          <div className="font-bold text-text-high">{g.name}</div>
                          <span className="font-mono text-xs text-primary">{g.code}</span>
                        </td>
                        <td className="px-3 py-4 text-center text-xs text-text-medium">
                          {g.category_name}
                        </td>
                        <td className="px-3 py-4 text-center">
                          <span className="rounded-full bg-surface-container px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-text-medium">
                            {g.difficulty}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-center font-mono text-sm font-bold text-text-high">
                          {g.active_questions_count} <span className="text-xs font-normal text-text-medium">variants</span>
                        </td>
                        <td className="py-4 pl-3 pr-6 text-right">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              isHealthy
                                ? "bg-emerald-400/20 text-emerald-300 border border-emerald-400/40"
                                : "bg-amber-400/20 text-amber-300 border border-amber-400/40"
                            }`}
                          >
                            <MaterialIcon name={isHealthy ? "check_circle" : "warning"} className="text-[12px]" />
                            {isHealthy ? "Healthy (≥2)" : "Shallow (<2)"}
                          </span>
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
