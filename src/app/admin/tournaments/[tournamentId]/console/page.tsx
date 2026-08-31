import { Metadata } from "next";

import { DisputeConsole } from "@/components/admin/dispute-console";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Tournament Console — Group Cup Admin",
  description: "Manage tournament competitor attempts, fair play infractions, and score adjustments.",
};

export default async function AdminTournamentConsolePage(props: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await props.params;

  return (
    <AppShell active="admin">
      <DisputeConsole tournamentId={tournamentId} />
    </AppShell>
  );
}
