import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { StandingsPanel } from "@/components/tournament/standings-panel";

export const metadata: Metadata = {
  title: "Tournament Results | Group Cup",
  description: "Official tournament leaderboard, rankings, and score breakdown.",
};

export default async function TournamentResultsPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <AppShell active="standings">
      <StandingsPanel tournamentId={tournamentId} />
    </AppShell>
  );
}
