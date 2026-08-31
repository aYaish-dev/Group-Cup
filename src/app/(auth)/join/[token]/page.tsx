import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { JoinForm } from "@/components/auth/join-form";

export const metadata: Metadata = {
  title: "Join | Group Cup",
  description: "Activate your private Group Cup invitation.",
};

export default async function TokenJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AppShell active="home">
      <JoinForm initialToken={token} />
    </AppShell>
  );
}
