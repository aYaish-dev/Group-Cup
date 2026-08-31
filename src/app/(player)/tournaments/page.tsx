import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { LobbyPanel } from "@/components/tournament/lobby-panel";

export const metadata: Metadata = {
  title: "Tournaments & Lobby | Group Cup",
  description: "Browse tournaments, prepare in the lobby, and enter live matches.",
};

export default function PlayerTournamentsPage() {
  return (
    <AppShell active="tournaments">
      <LobbyPanel />
    </AppShell>
  );
}
