"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(
          data.error === "INVALID_CREDENTIALS"
            ? "Incorrect email or password. Please try again."
            : data.error || "Sign in failed. Please try again.",
        );
      }

      // Full reload so the server re-reads the session cookie on all subsequent requests
      const sessionRes = await fetch("/api/auth/session");
      const sessionData = await sessionRes.json().catch(() => ({}));
      const role = sessionData?.profile?.role;

      const target =
        role === "OWNER" || role === "ADMIN" ? "/admin/dashboard" : "/tournaments";
      window.location.href = target;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main className="ambient-page relative flex min-h-[calc(100vh-4rem)] items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/40 bg-primary/10 text-primary shadow-[0_0_30px_rgba(125,211,252,0.25)]">
            <MaterialIcon name="emoji_events" className="text-[34px]" />
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-text-high">
            Group Cup
          </h1>
          <p className="mt-1 text-sm text-text-medium">
            Competitive Trivia &amp; Tournament Platform
          </p>
        </div>

        {/* Card */}
        <div className="glass-card relative rounded-2xl border border-outline-variant/30 p-6 sm:p-8 shadow-2xl">
          <h2 className="text-xl font-bold text-text-high">Sign In</h2>
          <p className="mt-1 text-xs text-text-medium">
            Enter your email and password to continue.
          </p>

          {error ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-400/40 bg-red-400/10 p-3 text-xs text-red-200"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-medium">
              Email Address
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm text-text-high placeholder:text-text-medium focus:border-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-medium">
              Password
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3.5 text-sm text-text-high placeholder:text-text-medium focus:border-primary focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] transition-all hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Signing In…" : "Sign In"}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-text-medium">
            Have an invitation?{" "}
            <Link href="/join" className="font-bold text-primary hover:underline">
              Redeem Invitation
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
