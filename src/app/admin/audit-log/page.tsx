"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type AuditEntry = {
  id: string | number;
  actor_user_id: string | null;
  actor_name: string | null;
  action_type: string;
  target_type: string;
  target_id: string | null;
  previous_value: unknown;
  new_value: unknown;
  reason: string | null;
  created_at: string;
};

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/audit-log")
      .then((res) => (res.ok ? res.json() : { logs: [] }))
      .then((data) => {
        if (!active) return;
        setLogs(data.logs || []);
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
                Audit Trail
              </span>
              <span className="text-xs text-text-medium">• Immutable Security Log</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Admin Audit History</h1>
            <p className="mt-1 text-sm text-text-medium">
              Immutable chronological record of all administrative actions, tournament publications, score adjustments, and dispute rulings.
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

        {/* Audit Log Table */}
        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Action Type</th>
                  <th className="px-3 py-3.5">Actor</th>
                  <th className="px-3 py-3.5 text-center">Target Entity</th>
                  <th className="px-3 py-3.5">Audit Reason / Justification</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      Loading audit trail...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      No administrative actions logged yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="transition-colors hover:bg-white/[0.02]">
                      <td className="py-4 pl-6 pr-3">
                        <span className="font-mono text-xs font-bold text-primary">
                          {log.action_type}
                        </span>
                      </td>
                      <td className="px-3 py-4 text-xs font-semibold text-text-high">
                        {log.actor_name || "Admin"}
                      </td>
                      <td className="px-3 py-4 text-center">
                        <span className="rounded-full border border-outline-variant/30 bg-surface-container px-2.5 py-0.5 font-mono text-[10px] uppercase text-text-medium">
                          {log.target_type}
                        </span>
                      </td>
                      <td className="py-4 px-3 text-xs text-text-high">
                        {log.reason || "System executed"}
                      </td>
                      <td className="py-4 pl-3 pr-6 text-right font-mono text-xs text-text-medium">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
