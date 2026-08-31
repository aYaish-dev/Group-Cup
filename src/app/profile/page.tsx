import { AppShell } from "@/components/app-shell";
import { ProfilePanel } from "@/components/profile/profile-panel";

export default function MyProfilePage() {
  return (
    <AppShell active="rankings">
      <ProfilePanel />
    </AppShell>
  );
}
