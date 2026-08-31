"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type ScoringSettings = {
  baseCorrectPoints: number;
  maxSpeedBonus: number;
  speedExponent: number;
  submissionGraceMs: number;
};

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<ScoringSettings>({
    baseCorrectPoints: 800,
    maxSpeedBonus: 200,
    speedExponent: 1.5,
    submissionGraceMs: 500,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) setSettings(data.settings);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update settings");
      setMessage("Scoring and platform settings saved successfully.");
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Configuration
              </span>
              <span className="text-xs text-text-medium">• Scoring Engine</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Scoring & System Settings</h1>
            <p className="mt-1 text-sm text-text-medium">
              Configure base points, exponential speed bonus curve parameters, and network grace periods.
            </p>
          </div>

          <Link
            href="/admin/dashboard"
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-low px-4 text-xs font-bold uppercase tracking-wider text-text-high hover:bg-surface-high"
          >
            <MaterialIcon name="dashboard" className="text-[18px]" />
            Dashboard
          </Link>
        </header>

        {message ? (
          <div role="status" className="rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm text-primary">
            {message}
          </div>
        ) : null}

        {/* Settings Form */}
        <div className="glass-card rounded-2xl border border-outline-variant/30 p-6 sm:p-8">
          <form onSubmit={handleSave} className="flex flex-col gap-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <label className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-high">
                  Base Correct Points
                </span>
                <span className="text-xs text-text-medium">
                  Guaranteed points awarded for every correct answer regardless of speed.
                </span>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  step={50}
                  value={settings.baseCorrectPoints}
                  onChange={(e) => setSettings({ ...settings, baseCorrectPoints: Number(e.target.value) })}
                  className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm font-mono text-text-high focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-high">
                  Maximum Speed Bonus
                </span>
                <span className="text-xs text-text-medium">
                  Peak speed points added for immediate, instantaneous correct answers.
                </span>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  step={25}
                  value={settings.maxSpeedBonus}
                  onChange={(e) => setSettings({ ...settings, maxSpeedBonus: Number(e.target.value) })}
                  className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm font-mono text-text-high focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-high">
                  Speed Exponent (Curve Steepness)
                </span>
                <span className="text-xs text-text-medium">
                  Power coefficient (remaining_ratio ^ exponent) governing speed decay.
                </span>
                <input
                  type="number"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={settings.speedExponent}
                  onChange={(e) => setSettings({ ...settings, speedExponent: Number(e.target.value) })}
                  className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm font-mono text-text-high focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-text-high">
                  Submission Grace Period (ms)
                </span>
                <span className="text-xs text-text-medium">
                  Network latency buffer accepting on-the-wire submissions without bonus.
                </span>
                <input
                  type="number"
                  min={0}
                  max={3000}
                  step={100}
                  value={settings.submissionGraceMs}
                  onChange={(e) => setSettings({ ...settings, submissionGraceMs: Number(e.target.value) })}
                  className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm font-mono text-text-high focus:border-primary"
                />
              </label>
            </div>

            <div className="flex justify-end pt-4 border-t border-outline-variant/20">
              <button
                type="submit"
                disabled={saving || loading}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-6 text-xs font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                <MaterialIcon name="save" className="text-[18px]" />
                {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
