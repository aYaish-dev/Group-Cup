import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { LobbyPanel } from "@/components/tournament/lobby-panel";

export const metadata: Metadata = {
  title: "Tournament Lobby",
  description: "Season 1 Opening Cup waiting room.",
};

export default function TournamentLobbyPage() {
  return (
    <AppShell active="tournament">
      <LobbyPanel />
    </AppShell>
  );
}

