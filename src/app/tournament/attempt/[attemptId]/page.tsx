import type { Metadata } from "next";

import { Gameplay } from "@/components/tournament/gameplay";

export const metadata: Metadata = {
  title: "Tournament Attempt",
  description: "Your private one-question-at-a-time Group Cup tournament attempt.",
  robots: { index: false, follow: false },
};

export default async function AttemptPage({ params }: PageProps<"/tournament/attempt/[attemptId]">) {
  const { attemptId } = await params;
  return <Gameplay attemptId={attemptId} />;
}

