import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { JoinForm } from "@/components/auth/join-form";

export const metadata: Metadata = {
  title: "Join | Group Cup",
  description: "Activate your private Group Cup invitation.",
};

export default function JoinPage() {
  return (
    <AppShell active="home">
      <JoinForm />
    </AppShell>
  );
}
