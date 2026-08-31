import type { Metadata } from "next";

import { Gameplay } from "@/components/tournament/gameplay";

export const metadata: Metadata = {
  title: "Live Match | Group Cup",
  description: "Live one-question-at-a-time Group Cup tournament match.",
  robots: { index: false, follow: false },
};

export default async function PlayAttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <Gameplay attemptId={attemptId} />;
}
