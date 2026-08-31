import { AppShell } from "@/components/app-shell";
import { ProfilePanel } from "@/components/profile/profile-panel";

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  return (
    <AppShell active="rankings">
      <ProfilePanel userId={userId} />
    </AppShell>
  );
}
