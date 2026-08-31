import { Metadata } from "next";

import { BlueprintSlotBuilder } from "@/components/admin/blueprint-slot-builder";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Tournament Blueprint Builder — Group Cup Admin",
  description: "Configure tournament slot equivalence groups and question pool depth.",
};

export default async function TournamentBlueprintPage(props: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await props.params;

  return (
    <AppShell active="admin">
      <BlueprintSlotBuilder tournamentId={tournamentId} />
    </AppShell>
  );
}
