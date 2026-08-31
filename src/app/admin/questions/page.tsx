import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { QuestionBank } from "@/components/admin/question-bank";

export const metadata: Metadata = {
  title: "Question Bank",
  description: "Manage Group Cup questions and equivalence pools.",
};

export default function QuestionBankPage() {
  return (
    <AppShell active="admin">
      <QuestionBank />
    </AppShell>
  );
}
