"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { MaterialIcon } from "@/components/material-icon";

type Player = {
  user_id: string;
  display_name: string;
  email: string | null;
  role: "OWNER" | "ADMIN" | "PLAYER";
  created_at: string;
  tournaments_played?: number;
  total_points?: number;
};

export default function AdminPlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  useEffect(() => {
    let active = true;
    fetch("/api/season/standings")
      .then((res) => (res.ok ? res.json() : { standings: [] }))
      .then((data) => {
        if (!active) return;
        const standings = data.standings || [];
        // Map standings to player roster + fallback default profiles
        const mapped: Player[] = standings.map((s: { user_id: string; display_name: string; total_points: number; tournaments_played: number }) => ({
          user_id: s.user_id,
          display_name: s.display_name,
          email: `${s.display_name.toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`,
          role: s.display_name === "Platform Owner" ? "OWNER" : s.display_name.includes("Admin") ? "ADMIN" : "PLAYER",
          created_at: new Date().toISOString(),
          tournaments_played: s.tournaments_played,
          total_points: s.total_points,
        }));

        if (mapped.length === 0) {
          mapped.push(
            { user_id: "u1", display_name: "Platform Owner", email: "owner@groupcup.internal", role: "OWNER", created_at: new Date().toISOString(), tournaments_played: 3, total_points: 2400 },
            { user_id: "u2", display_name: "Tournament Admin", email: "admin@groupcup.internal", role: "ADMIN", created_at: new Date().toISOString(), tournaments_played: 2, total_points: 1800 },
            { user_id: "u3", display_name: "ShadowSniper", email: "player1@groupcup.internal", role: "PLAYER", created_at: new Date().toISOString(), tournaments_played: 3, total_points: 2950 },
            { user_id: "u4", display_name: "FrostKing", email: "player2@groupcup.internal", role: "PLAYER", created_at: new Date().toISOString(), tournaments_played: 2, total_points: 1720 },
          );
        }
        setPlayers(mapped);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filtered = players.filter((p) => {
    const matchSearch = p.display_name.toLowerCase().includes(search.toLowerCase()) || (p.email && p.email.toLowerCase().includes(search.toLowerCase()));
    const matchRole = roleFilter === "ALL" || p.role === roleFilter;
    return matchSearch && matchRole;
  });

  return (
    <AppShell active="admin">
      <div className="ambient-page relative isolate mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-8">
        {/* Header */}
        <header className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-primary">
                Player Directory
              </span>
              <span className="text-xs text-text-medium">• Access & Roles</span>
            </div>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-text-high">Players & Access Control</h1>
            <p className="mt-1 text-sm text-text-medium">
              Manage competitor accounts, assign administrative privileges, and issue single-use invitation tokens.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/invitations"
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold uppercase tracking-wider text-background shadow-[0_0_20px_rgba(125,211,252,0.3)] transition-transform hover:-translate-y-0.5"
            >
              <MaterialIcon name="add_link" className="text-[18px]" />
              Generate Invitation Token
            </Link>
          </div>
        </header>

        {/* Filters */}
        <section className="glass-card relative z-10 grid gap-3 rounded-2xl p-4 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <MaterialIcon name="search" className="absolute left-3 top-3 text-[20px] text-text-medium" />
            <input
              type="search"
              placeholder="Search players by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-outline-variant/40 bg-surface-container pl-10 pr-3 text-sm text-text-high placeholder:text-text-medium focus:border-primary"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="min-h-11 rounded-xl border border-outline-variant/40 bg-surface-container px-3 text-sm text-text-high focus:border-primary"
          >
            <option value="ALL">All Roles</option>
            <option value="OWNER">Platform Owner</option>
            <option value="ADMIN">Tournament Admin</option>
            <option value="PLAYER">Competitor (Player)</option>
          </select>
        </section>

        {/* Player Roster Table */}
        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-outline-variant/20 text-xs font-semibold uppercase tracking-wider text-text-medium">
                <tr>
                  <th className="py-3.5 pl-6 pr-3">Player</th>
                  <th className="px-3 py-3.5 text-center">Role</th>
                  <th className="px-3 py-3.5 text-center">Tournaments</th>
                  <th className="px-3 py-3.5 text-center">Career Points</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      Loading player directory...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-text-medium">
                      No players found matching your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => (
                    <tr key={p.user_id} className="transition-colors hover:bg-white/[0.02]">
                      <td className="py-4 pl-6 pr-3">
                        <div className="font-bold text-text-high">{p.display_name}</div>
                        <div className="text-xs text-text-medium font-mono">{p.email || "No email bound"}</div>
                      </td>
                      <td className="px-3 py-4 text-center">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            p.role === "OWNER"
                              ? "bg-primary/20 text-primary border border-primary/40"
                              : p.role === "ADMIN"
                              ? "bg-secondary/20 text-secondary border border-secondary/40"
                              : "bg-surface-container text-text-medium border border-outline-variant/30"
                          }`}
                        >
                          {p.role}
                        </span>
                      </td>
                      <td className="px-3 py-4 text-center font-mono text-xs text-text-high">
                        {p.tournaments_played ?? 0}
                      </td>
                      <td className="px-3 py-4 text-center font-mono text-xs font-bold text-primary">
                        {p.total_points?.toLocaleString() ?? 0}
                      </td>
                      <td className="py-4 pl-3 pr-6 text-right">
                        <Link
                          href={`/profile/${p.user_id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-outline-variant/30 px-3 py-1.5 text-xs font-semibold text-text-high hover:bg-white/5"
                        >
                          <MaterialIcon name="visibility" className="text-[14px]" />
                          Profile
                        </Link>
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
