import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { DisputeConsole } from "@/components/admin/dispute-console";

export const metadata: Metadata = {
  title: "Tournament Attempts & Disputes | Group Cup Admin",
  description: "Monitor live competitor attempts, review Fair Play telemetry, and adjust scores.",
};

export default function AdminAttemptsPage() {
  return (
    <AppShell active="admin">
      <DisputeConsole />
    </AppShell>
  );
}
