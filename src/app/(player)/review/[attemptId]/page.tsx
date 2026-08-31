import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { AttemptReviewPanel } from "@/components/tournament/attempt-review-panel";

export const metadata: Metadata = {
  title: "Attempt Review | Group Cup",
  description: "Detailed performance breakdown of your Group Cup tournament attempt.",
};

export default async function PlayerReviewPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return (
    <AppShell active="standings">
      <AttemptReviewPanel attemptId={attemptId} />
    </AppShell>
  );
}
