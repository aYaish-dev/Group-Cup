"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

import { MaterialIcon } from "@/components/material-icon";

type InvitationStatus = "AVAILABLE" | "CLAIMED" | "REDEEMED" | "REVOKED" | "EXPIRED";
type Invitation = {
  invitation_id: string;
  intended_name: string;
  status: InvitationStatus;
  expires_at: string;
  redeemed_by_name: string | null;
  created_at: string;
  tokenPreview?: string;
  inviteUrl?: string;
};

const demoInvitations: Invitation[] = [
  { invitation_id: "demo-available", intended_name: "Omar", status: "AVAILABLE", expires_at: new Date(Date.now() + 604800000).toISOString(), redeemed_by_name: null, created_at: new Date().toISOString(), tokenPreview: "8KZ71P" },
  { invitation_id: "demo-redeemed", intended_name: "Frost King", status: "REDEEMED", expires_at: new Date().toISOString(), redeemed_by_name: "Frost King", created_at: new Date().toISOString(), tokenPreview: "J9X2M4" },
  { invitation_id: "demo-revoked", intended_name: "Old invite", status: "REVOKED", expires_at: new Date().toISOString(), redeemed_by_name: null, created_at: new Date().toISOString(), tokenPreview: "L4Q9V1" },
];

export function InvitationManager() {
  const [invitations, setInvitations] = useState<Invitation[]>(demoInvitations);
  const [showCreate, setShowCreate] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/invitations")
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<{ invitations: Invitation[] }>;
      })
      .then((payload) => {
        if (active) setInvitations(payload.invitations);
      })
      .catch(() => {
        // Keep representative design data visible until an administrator signs in.
      });
    return () => { active = false; };
  }, []);

  async function createInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intendedName: form.get("intendedName"), expiresInDays: Number(form.get("expiresInDays")) }),
      });
      const payload = await response.json() as { invitationId?: string; intendedName?: string; tokenPreview?: string; inviteUrl?: string; expiresAt?: string; error?: string };
      if (!response.ok || !payload.invitationId || !payload.inviteUrl) throw new Error(payload.error ?? "Invitation could not be generated.");
      setInvitations((current) => [{
        invitation_id: payload.invitationId!,
        intended_name: payload.intendedName!,
        status: "AVAILABLE",
        expires_at: payload.expiresAt!,
        redeemed_by_name: null,
        created_at: new Date().toISOString(),
        tokenPreview: payload.tokenPreview,
        inviteUrl: payload.inviteUrl,
      }, ...current.filter((item) => !item.invitation_id.startsWith("demo-"))]);
      setShowCreate(false);
      setMessage("Invitation generated. Copy it now—the full link is shown only once.");
    } catch (error) {
      setMessage(error instanceof Error && error.message === "Forbidden" ? "Sign in as an administrator to generate invitations." : "Invitation could not be generated.");
    } finally {
      setPending(false);
    }
  }

  async function revokeInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!revokeTarget) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/invitations/revoke", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invitationId: revokeTarget.invitation_id, reason: form.get("reason") }),
      });
      if (!response.ok) throw new Error();
      setInvitations((current) => current.map((item) => item.invitation_id === revokeTarget.invitation_id ? { ...item, status: "REVOKED", inviteUrl: undefined } : item));
      setRevokeTarget(null);
      setMessage("Invitation revoked and recorded in the audit log.");
    } catch {
      setMessage("The invitation could not be revoked.");
    } finally {
      setPending(false);
    }
  }

  async function copyInvitation(invitation: Invitation) {
    if (!invitation.inviteUrl) return;
    await navigator.clipboard.writeText(invitation.inviteUrl);
    setCopiedId(invitation.invitation_id);
    window.setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="ambient-page relative isolate mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 sm:px-8">
      <header className="relative z-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary/70">Admin Control Center</p>
          <h1 className="text-3xl font-bold tracking-tight text-on-surface">Invites</h1>
          <p className="mt-2 text-sm text-on-surface-variant">Private, one-use account activation links.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/questions" className="flex min-h-11 items-center gap-2 rounded-full border border-outline-variant/30 px-4 text-xs font-semibold text-on-surface-variant hover:bg-white/5 hover:text-on-surface"><MaterialIcon name="quiz" className="text-[19px]" />Questions</Link>
          <button type="button" onClick={() => { setMessage(""); setShowCreate(true); }} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-primary-container px-5 text-xs font-bold uppercase tracking-wider text-on-primary shadow-[0_0_18px_rgba(125,211,252,0.18)] transition-colors hover:bg-primary"><MaterialIcon name="add" className="text-[19px]" />Generate</button>
        </div>
      </header>

      {message ? <p aria-live="polite" className="relative z-10 rounded-lg border border-primary/20 bg-primary/10 p-3 text-sm text-primary">{message}</p> : null}

      <section aria-label="Invitation list" className="relative z-10 grid gap-3">
        {invitations.map((invitation) => {
          const available = invitation.status === "AVAILABLE" || invitation.status === "CLAIMED";
          const statusText = invitation.status === "REDEEMED" ? `Used by ${invitation.redeemed_by_name ?? invitation.intended_name}` : invitation.status === "AVAILABLE" ? `Pending for ${invitation.intended_name}` : invitation.status === "CLAIMED" ? "Activation in progress" : invitation.status === "EXPIRED" ? "Expired" : "Revoked";
          return (
            <article key={invitation.invitation_id} className={`relative overflow-hidden rounded-xl border p-4 backdrop-blur-xl ${available ? "border-border bg-surface-container/65" : invitation.status === "REVOKED" ? "border-red-300/20 bg-red-300/5 opacity-70" : "border-border/50 bg-surface-low/45 opacity-80"}`}>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent" />
              <div className="relative z-10 flex items-start justify-between gap-4">
                <div>
                  <span className={`font-mono text-sm font-bold uppercase tracking-[0.24em] ${available ? "text-primary" : "text-on-surface-variant line-through"}`}>{invitation.tokenPreview ?? invitation.invitation_id.slice(0, 6)}</span>
                  <div className="mt-2 flex items-center gap-2 text-sm text-on-surface-variant">
                    <span className={`h-2 w-2 rounded-full ${available ? "bg-primary shadow-[0_0_8px_rgba(125,211,252,0.8)]" : invitation.status === "REVOKED" ? "bg-red-300" : "bg-outline"}`} />
                    <span>{statusText}</span>
                  </div>
                  <p className="mt-2 text-xs text-outline">Expires {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(invitation.expires_at))}</p>
                </div>
                <MaterialIcon name={available ? "mark_email_unread" : invitation.status === "REDEEMED" ? "how_to_reg" : "link_off"} className="text-on-surface-variant" />
              </div>
              {available ? (
                <div className="relative z-10 mt-4 flex gap-2 border-t border-border/60 pt-3">
                  <button type="button" disabled={!invitation.inviteUrl} onClick={() => copyInvitation(invitation)} className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-surface-highest text-xs font-semibold text-on-surface transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-45"><MaterialIcon name={copiedId === invitation.invitation_id ? "check" : "content_copy"} className="text-[18px]" />{copiedId === invitation.invitation_id ? "Copied" : invitation.inviteUrl ? "Copy link" : "Link shown once"}</button>
                  <button type="button" onClick={() => setRevokeTarget(invitation)} className="min-h-11 flex-1 cursor-pointer rounded-lg border border-red-300/30 text-xs font-semibold text-red-200 transition-colors hover:bg-red-300/10">Revoke</button>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      {showCreate ? (
        <Modal title="Generate invitation" onClose={() => setShowCreate(false)}>
          <form onSubmit={createInvitation} className="flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Player name<input name="intendedName" required minLength={1} maxLength={80} autoFocus className="min-h-12 rounded-lg border border-outline-variant/40 bg-background/65 px-4 text-base font-normal normal-case tracking-normal text-on-surface" placeholder="e.g. Ahmad" /></label>
            <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Expires after<select name="expiresInDays" defaultValue="7" className="min-h-12 rounded-lg border border-outline-variant/40 bg-background/65 px-4 text-base font-normal normal-case tracking-normal text-on-surface"><option value="1">1 day</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></label>
            <div className="mt-2 flex justify-end gap-3"><button type="button" onClick={() => setShowCreate(false)} className="min-h-11 cursor-pointer px-4 text-sm text-on-surface-variant">Cancel</button><button disabled={pending} className="min-h-11 cursor-pointer rounded-lg bg-primary px-6 text-sm font-bold text-on-primary disabled:cursor-wait disabled:opacity-60">{pending ? "Generating..." : "Generate link"}</button></div>
          </form>
        </Modal>
      ) : null}

      {revokeTarget ? (
        <Modal title="Revoke invitation" onClose={() => setRevokeTarget(null)}>
          <form onSubmit={revokeInvitation} className="flex flex-col gap-4">
            <p className="text-sm leading-6 text-on-surface-variant">This immediately prevents {revokeTarget.intended_name} from activating the link. The action is permanent and audited.</p>
            <label className="flex flex-col gap-2 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Reason<textarea name="reason" required minLength={3} maxLength={300} autoFocus className="h-24 resize-none rounded-lg border border-outline-variant/40 bg-background/65 p-3 text-base font-normal normal-case tracking-normal text-on-surface" placeholder="Why is this invitation being revoked?" /></label>
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setRevokeTarget(null)} className="min-h-11 cursor-pointer px-4 text-sm text-on-surface-variant">Cancel</button><button disabled={pending} className="min-h-11 cursor-pointer rounded-lg bg-red-300 px-6 text-sm font-bold text-slate-950 disabled:cursor-wait disabled:opacity-60">{pending ? "Revoking..." : "Revoke"}</button></div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close dialog" onClick={onClose} className="absolute inset-0 cursor-default bg-background/80 backdrop-blur-sm" />
      <div className="safe-bottom relative w-full max-w-md rounded-t-2xl border border-primary/20 bg-surface-high p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-bold text-on-surface">{title}</h2><button type="button" onClick={onClose} aria-label="Close" className="grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-full text-on-surface-variant hover:bg-white/5"><MaterialIcon name="close" /></button></div>
        {children}
      </div>
    </div>
  );
}

