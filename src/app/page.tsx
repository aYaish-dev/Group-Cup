import { AppShell } from "@/components/app-shell";
import { DynamicDashboard } from "@/components/dashboard/dynamic-dashboard";

export default function DashboardPage() {
  return (
    <AppShell active="home">
      <DynamicDashboard />
    </AppShell>
  );
}
