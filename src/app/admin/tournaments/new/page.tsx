import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { TournamentBuilder } from "@/components/admin/tournament-builder";

export const metadata: Metadata = {
  title: "Create Tournament",
  description: "Configure and create a new Group Cup tournament.",
};

export default function CreateTournamentPage() {
  return (
    <AppShell active="admin">
      <TournamentBuilder />
    </AppShell>
  );
}

