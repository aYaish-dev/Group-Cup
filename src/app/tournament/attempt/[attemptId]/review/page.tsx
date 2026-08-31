import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { AttemptReviewPanel } from "@/components/tournament/attempt-review-panel";

export const metadata: Metadata = {
  title: "Attempt Review",
  description: "Detailed performance breakdown of your Group Cup tournament attempt.",
};

export default async function AttemptReviewPage({ params }: PageProps<"/tournament/attempt/[attemptId]/review">) {
  const { attemptId } = await params;
  return (
    <AppShell active="rankings">
      <AttemptReviewPanel attemptId={attemptId} />
    </AppShell>
  );
}
