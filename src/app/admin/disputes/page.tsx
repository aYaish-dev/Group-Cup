import { Metadata } from "next";

import { DisputeConsole } from "@/components/admin/dispute-console";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Dispute & Attempts Console — Group Cup Admin",
  description: "Manage tournament competitor attempts, fair play infractions, and score adjustments.",
};

export default function AdminDisputesPage() {
  return (
    <AppShell active="admin">
      <DisputeConsole />
    </AppShell>
  );
}
