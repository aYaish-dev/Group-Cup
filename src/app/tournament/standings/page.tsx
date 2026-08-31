import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { StandingsPanel } from "@/components/tournament/standings-panel";

export const metadata: Metadata = {
  title: "Tournament Standings",
  description: "Official results, ranks, and leaderboard for Group Cup tournaments.",
};

export default function TournamentStandingsPage() {
  return (
    <AppShell active="rankings">
      <StandingsPanel />
    </AppShell>
  );
}
