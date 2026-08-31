import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { InvitationManager } from "@/components/admin/invitation-manager";

export const metadata: Metadata = {
  title: "Invitations",
  description: "Generate and revoke private Group Cup player invitations.",
};

export default function InvitationsPage() {
  return <AppShell active="admin"><InvitationManager /></AppShell>;
}

