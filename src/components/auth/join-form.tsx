"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { MaterialIcon } from "@/components/material-icon";

export function JoinForm({ initialToken = "" }: { initialToken?: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "submitting" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = {
      token: String(form.get("token") ?? "").trim(),
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    };
    setStatus("submitting");
    setMessage("");

    try {
      const redemption = await fetch("/api/auth/redeem-invitation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(credentials),
      });
      if (!redemption.ok) throw new Error("This invitation is invalid, expired, or already used.");

      const signIn = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: credentials.email, password: credentials.password }),
      });
      if (!signIn.ok) {
        router.push("/login");
        return;
      }

      router.push("/tournaments");
      router.refresh();
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Invitation activation failed.");
    }
  }

  const inputClass = "min-h-12 w-full rounded-xl border border-border bg-background px-4 text-on-surface shadow-inner placeholder:text-outline/60 focus:border-primary/70";

  return (
    <div className="ambient-page relative isolate flex min-h-[calc(100svh-9rem)] items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute h-96 w-96 rounded-full bg-primary/15 blur-[100px]" />
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
        <h1 className="mb-8 text-center text-5xl font-bold uppercase tracking-[-0.06em] text-primary [text-shadow:0_0_20px_rgba(125,211,252,0.4)]">Group Cup</h1>
        <form onSubmit={submit} className="glass-card flex w-full flex-col gap-5 rounded-2xl p-6 sm:p-8">
          <div className="text-center">
            <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-primary/25 bg-primary/10 text-primary"><MaterialIcon name="key" /></span>
            <h2 className="text-xl font-bold text-on-surface">Activate your invitation</h2>
            <p className="mt-2 text-sm leading-6 text-on-surface-variant">Create your private player account and enter the tournament lobby.</p>
          </div>

          <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Invitation token
            <input name="token" defaultValue={initialToken} required minLength={24} maxLength={160} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={`${inputClass} text-center font-mono tracking-wider`} placeholder="Paste your invitation token" />
          </label>
          <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Email
            <input name="email" required type="email" autoComplete="email" className={inputClass} placeholder="you@example.com" />
          </label>
          <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Password
            <input name="password" required type="password" minLength={10} maxLength={128} autoComplete="new-password" className={inputClass} placeholder="At least 10 characters" />
          </label>

          {message ? <p role="alert" className="rounded-lg border border-red-300/25 bg-red-300/10 p-3 text-sm leading-5 text-red-100">{message}</p> : null}

          <button type="submit" disabled={status === "submitting"} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold uppercase tracking-wider text-on-primary shadow-[0_0_15px_rgba(125,211,252,0.3)] transition-colors hover:bg-primary-dim disabled:cursor-wait disabled:opacity-60">
            {status === "submitting" ? <><MaterialIcon name="progress_activity" className="animate-spin text-[20px]" />Activating...</> : <>Join tournament<MaterialIcon name="arrow_forward" className="text-[20px]" /></>}
          </button>
          <Link href="/login" className="min-h-11 self-center px-4 py-3 text-center text-sm text-on-surface-variant transition-colors hover:text-primary">Already have an account? Log in</Link>
        </form>
      </div>
    </div>
  );
}

