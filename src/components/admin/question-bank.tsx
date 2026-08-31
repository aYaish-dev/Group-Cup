"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import { QuestionAnalytics } from "@/components/admin/question-analytics";
import { MaterialIcon } from "@/components/material-icon";

type DifficultyCode = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";

type Category = { id: string; name: string };
type EquivalenceGroup = { id: string; code: string; name: string; categoryId: string; difficulty: DifficultyCode };
type Taxonomy = { categories: Category[]; groups: EquivalenceGroup[] };

type Question = {
  id: string;
  text: string;
  answers: string[];
  category: string;
  categoryId: string;
  difficulty: string;
  difficultyCode: DifficultyCode;
  group: string;
  groupId: string | null;
};

function difficultyStyle(difficultyCode: DifficultyCode) {
  if (difficultyCode === "MEDIUM") return "border-tertiary/20 bg-amber-300/10 text-amber-200";
  if (difficultyCode === "HARD" || difficultyCode === "VERY_HARD") return "border-red-300/20 bg-red-300/10 text-red-200";
  return "border-primary/20 bg-primary-container/15 text-primary-dim";
}

export function QuestionBank() {
  const [activeTab, setActiveTab] = useState<"bank" | "analytics">("bank");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>({ categories: [], groups: [] });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [group, setGroup] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "error">("idle");
  const [saveError, setSaveError] = useState("");

  const loadData = () => {
    Promise.all([
      fetch("/api/admin/questions").then((response) => (response.ok ? response.json() : Promise.reject())),
      fetch("/api/admin/question-taxonomy").then((response) => (response.ok ? response.json() : Promise.reject())),
    ])
      .then(([questionPayload, taxonomyPayload]: [{ questions: Record<string, unknown>[] }, Taxonomy]) => {
        setTaxonomy(taxonomyPayload);
        setQuestions(
          (questionPayload.questions ?? []).map((row) => {
            const difficultyCode = String(row.difficulty) as DifficultyCode;
            const categoryName = String(row.category_name);
            return {
              id: String(row.question_id),
              text: String(row.question_text),
              answers: [row.option_1, row.option_2, row.option_3, row.option_4].map(String),
              category: categoryName,
              categoryId: String(row.category_id),
              difficulty: difficultyCode,
              difficultyCode,
              group: row.equivalence_group_code ? String(row.equivalence_group_code) : "—",
              groupId: row.equivalence_group_id ? String(row.equivalence_group_id) : null,
            };
          }),
        );
      })
      .catch(() => {
        // Handled via empty state
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredQuestions = useMemo(() => {
    return questions.filter((item) => {
      const matchSearch = item.text.toLowerCase().includes(search.toLowerCase());
      const matchCategory = !category || item.categoryId === category;
      const matchDifficulty = !difficulty || item.difficultyCode === difficulty;
      const matchGroup = !group || item.groupId === group;
      return matchSearch && matchCategory && matchDifficulty && matchGroup;
    });
  }, [category, difficulty, group, questions, search]);

  const filteredGroups = useMemo(() => {
    return taxonomy.groups.filter((item) => !category || item.categoryId === category);
  }, [category, taxonomy.groups]);

  async function handleCreateQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaveState("saving");
    setSaveError("");

    const categoryId = String(form.get("categoryId") ?? "");
    const selectedGroup = taxonomy.groups.find((item) => item.id === form.get("equivalenceGroupId"));

    const payload = {
      categoryId,
      equivalenceGroupId: selectedGroup?.id ?? null,
      difficulty: selectedGroup?.difficulty ?? (form.get("difficulty") as DifficultyCode) ?? "MEDIUM",
      questionText: String(form.get("questionText") ?? ""),
      options: [
        String(form.get("option1") ?? ""),
        String(form.get("option2") ?? ""),
        String(form.get("option3") ?? ""),
        String(form.get("option4") ?? ""),
      ],
      correctOption: 1,
      expectedSeconds: Number(form.get("expectedSeconds") ?? 15),
    };

    try {
      const response = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to create question");
      setSaveState("idle");
      setIsOpen(false);
      loadData();
    } catch (err: unknown) {
      setSaveState("error");
      setSaveError(err instanceof Error ? err.message : "Failed to create question");
    }
  }

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
      {/* Header with Tab Navigation */}
      <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">Admin Question Suite</span>
          <h1 className="text-3xl font-extrabold tracking-tight text-text-high">Question Bank & Taxonomy</h1>
          <p className="mt-1 text-sm text-text-medium">
            Manage randomized equivalence pools, difficulty balancing, and performance calibration.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex rounded-xl border border-outline-variant/30 bg-surface-low p-1">
            <button
              type="button"
              onClick={() => setActiveTab("bank")}
              className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                activeTab === "bank" ? "bg-primary text-background" : "text-text-medium hover:text-text-high"
              }`}
            >
              Question Bank
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                activeTab === "analytics" ? "bg-primary text-background" : "text-text-medium hover:text-text-high"
              }`}
            >
              Performance Analytics
            </button>
          </div>

          {activeTab === "bank" ? (
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] hover:-translate-y-0.5 transition-transform"
            >
              <MaterialIcon name="add" className="text-[18px]" />
              New Question
            </button>
          ) : null}
        </div>
      </header>

      {activeTab === "analytics" ? (
        <QuestionAnalytics />
      ) : (
        <>
          {/* Filters & Search */}
          <section className="glass-card relative z-10 grid gap-3 rounded-2xl p-4 sm:grid-cols-4">
            <div className="relative sm:col-span-1">
              <MaterialIcon name="search" className="absolute left-3 top-3 text-[20px] text-text-medium" />
              <input
                type="search"
                placeholder="Search question text..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-outline-variant/40 bg-surface-container pl-10 pr-3 text-sm text-text-high placeholder:text-text-medium focus:border-primary"
              />
            </div>

            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setGroup("");
              }}
              className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high focus:border-primary"
            >
              <option value="">All Categories</option>
              {taxonomy.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high focus:border-primary"
            >
              <option value="">All Equivalence Groups</option>
              {filteredGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} — {g.name}
                </option>
              ))}
            </select>

            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high focus:border-primary"
            >
              <option value="">All Difficulties</option>
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
              <option value="VERY_HARD">Very Hard</option>
            </select>
          </section>

          {/* Question List */}
          {loading ? (
            <div className="flex min-h-64 items-center justify-center p-8">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="rounded-2xl border border-outline-variant/30 bg-surface-low p-12 text-center text-sm text-text-medium">
              No questions found matching your filter criteria.
            </div>
          ) : (
            <div className="relative z-10 grid grid-cols-1 gap-4">
              {filteredQuestions.map((q) => (
                <article
                  key={q.id}
                  className="glass-card flex flex-col gap-4 rounded-2xl border border-outline-variant/25 p-5 transition-colors hover:border-primary/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
                        {q.category}
                      </span>
                      <span className="rounded-full border border-outline-variant/30 bg-surface-container px-2.5 py-0.5 font-mono text-xs text-text-medium">
                        {q.group}
                      </span>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${difficultyStyle(q.difficultyCode)}`}>
                      {q.difficulty}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-text-high">{q.text}</h3>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {q.answers.map((ans, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-2.5 text-xs ${
                          idx === 0
                            ? "border-primary/50 bg-primary/10 font-bold text-primary"
                            : "border-outline-variant/20 bg-surface-container/50 text-text-medium"
                        }`}
                      >
                        <span className="font-mono opacity-60 mr-1.5">{idx + 1}.</span>
                        {ans} {idx === 0 ? "✓" : ""}
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* New Question Modal */}
      {isOpen ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md">
          <div className="glass-card w-full max-w-2xl rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-text-high">Create New Question Variant</h2>
            <p className="mt-1 text-sm text-text-medium">
              Add a question variant to an equivalence group for cheat-resistant tournament rotations.
            </p>

            {saveError ? (
              <p role="alert" className="mt-3 rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-xs text-red-200">
                {saveError}
              </p>
            ) : null}

            <form onSubmit={handleCreateQuestion} className="mt-4 flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Category
                  <select name="categoryId" required className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high">
                    <option value="">Select Category</option>
                    {taxonomy.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Equivalence Group
                  <select name="equivalenceGroupId" required className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high">
                    <option value="">Select Group</option>
                    {taxonomy.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.code} — {g.name} ({g.difficulty})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                Question Text
                <textarea
                  name="questionText"
                  required
                  rows={2}
                  placeholder="Enter the question prompt..."
                  className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Correct Answer (Option 1)
                  <input
                    type="text"
                    name="option1"
                    required
                    placeholder="Correct answer"
                    className="rounded-lg border border-primary/50 bg-primary/5 p-2.5 text-sm text-text-high"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Distractor (Option 2)
                  <input
                    type="text"
                    name="option2"
                    required
                    placeholder="Incorrect answer"
                    className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Distractor (Option 3)
                  <input
                    type="text"
                    name="option3"
                    required
                    placeholder="Incorrect answer"
                    className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-text-medium">
                  Distractor (Option 4)
                  <input
                    type="text"
                    name="option4"
                    required
                    placeholder="Incorrect answer"
                    className="rounded-lg border border-outline-variant/40 bg-surface-low p-2.5 text-sm text-text-high"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="min-h-10 rounded-lg border border-outline-variant/30 px-4 text-xs font-bold text-text-medium hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveState === "saving"}
                  className="min-h-10 rounded-lg bg-primary px-5 text-xs font-bold uppercase tracking-wider text-background hover:bg-primary/90 disabled:opacity-50"
                >
                  {saveState === "saving" ? "Saving..." : "Create Question"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
