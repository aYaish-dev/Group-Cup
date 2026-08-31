import { AppShell } from "@/components/app-shell";
import { SeasonStandingsPanel } from "@/components/season/season-standings-panel";

export default function SeasonStandingsPage() {
  return (
    <AppShell active="rankings">
      <SeasonStandingsPanel />
    </AppShell>
  );
}
