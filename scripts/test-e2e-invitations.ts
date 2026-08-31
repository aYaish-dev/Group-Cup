import assert from "node:assert/strict";

const BASE_URL = "http://127.0.0.1:3000";
const SUPABASE_URL = "http://127.0.0.1:54321";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

async function loginUser(email: string, password = "GroupCup2026!") {
  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    body: JSON.stringify({ email, password }),
  });
  const authData = await authRes.json();
  if (!authRes.ok || !authData.access_token) {
    throw new Error(`Auth failed for ${email}: ${JSON.stringify(authData)}`);
  }

  const nextRes = await fetch(`${BASE_URL}/api/auth/sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookieHeader = nextRes.headers.get("set-cookie") || "";

  // Guard against slight container clock skew
  await new Promise((r) => setTimeout(r, 600));

  return {
    token: authData.access_token,
    user: authData.user,
    cookie: cookieHeader,
  };
}

async function runInvitationsE2E() {
  console.log("==================================================");
  console.log("🎟️ STARTING PLAYER INVITATIONS & ONBOARDING AUDIT");
  console.log("==================================================");

  // 1. Authenticate Admin
  console.log("\n[1/6] Authenticating Tournament Admin (admin@groupcup.internal)...");
  const admin = await loginUser("admin@groupcup.internal");
  assert.ok(admin.token, "Admin token obtained");
  console.log("  ✓ Admin authenticated successfully");

  // 2. Generate Single-Use Invitation
  console.log("\n[2/6] Generating Single-Use Player Invitation for 'Viper'...");
  const inviteRes = await fetch(`${BASE_URL}/api/admin/invitations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: admin.cookie,
      Authorization: `Bearer ${admin.token}`,
    },
    body: JSON.stringify({
      intendedName: "Viper",
      expiresInDays: 7,
    }),
  });

  const inviteData = await inviteRes.json();
  assert.equal(inviteRes.status, 201, "Invitation created 201");
  assert.ok(inviteData.invitationId, "Invitation ID returned");
  assert.ok(inviteData.inviteUrl, "Full invite URL returned");
  assert.ok(inviteData.tokenPreview, "Token preview generated");

  // Extract raw token from inviteUrl
  const urlParts = inviteData.inviteUrl.split("/join/");
  const rawToken = urlParts[1];
  assert.ok(rawToken && rawToken.length >= 24, "Raw token successfully extracted");
  console.log(`  ✓ Invitation generated: ${inviteData.invitationId}`);
  console.log(`  ✓ Token preview: ${inviteData.tokenPreview} (URL: ${inviteData.inviteUrl})`);

  // 3. Verify Invitation appears in Admin Listing
  console.log("\n[3/6] Verifying Invitation in Admin Listing...");
  const listRes = await fetch(`${BASE_URL}/api/admin/invitations`, {
    headers: {
      Cookie: admin.cookie,
      Authorization: `Bearer ${admin.token}`,
    },
  });
  const listData = await listRes.json();
  assert.equal(listRes.status, 200, "Listing returned 200");
  const createdInv = listData.invitations.find((i: { invitation_id: string }) => i.invitation_id === inviteData.invitationId);
  assert.ok(createdInv, "Created invitation found in listing");
  assert.equal(createdInv.intended_name, "Viper");
  assert.equal(createdInv.status, "AVAILABLE");
  console.log("  ✓ Invitation status confirmed as AVAILABLE in database");

  // 4. Redeem Invitation & Create New Player Account
  console.log("\n[4/6] Redeeming Invitation to Create New Player Account...");
  const newPlayerEmail = `viper_${Date.now()}@groupcup.internal`;
  const redeemRes = await fetch(`${BASE_URL}/api/auth/redeem-invitation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      email: newPlayerEmail,
      password: "GroupCup2026!",
    }),
  });

  const redeemData = await redeemRes.json();
  assert.equal(redeemRes.status, 201, "Redeem returned 201");
  assert.equal(redeemData.ok, true, "Account creation confirmed");
  console.log(`  ✓ Account activated for ${newPlayerEmail}`);

  // Authenticate the newly onboarded player
  const newPlayer = await loginUser(newPlayerEmail, "GroupCup2026!");
  assert.ok(newPlayer.token, "New player can sign in immediately");

  // Check player profile
  const profileRes = await fetch(`${BASE_URL}/api/profile`, {
    headers: {
      Cookie: newPlayer.cookie,
      Authorization: `Bearer ${newPlayer.token}`,
    },
  });
  const profileData = await profileRes.json();
  assert.equal(profileRes.status, 200, "Profile query 200");
  const playerProfile = profileData.profile?.profile;
  assert.equal(playerProfile?.role, "PLAYER", "Role assigned as PLAYER");
  assert.equal(playerProfile?.display_name, "Viper", "Display name matches invitation");
  console.log(`  ✓ Player session confirmed: Role = ${playerProfile.role}, Name = "${playerProfile.display_name}"`);

  // 5. Verify Token Replay Attack is Blocked
  console.log("\n[5/6] Verifying Replay Prevention (Re-using Redeemed Token)...");
  const replayRes = await fetch(`${BASE_URL}/api/auth/redeem-invitation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      email: `another_${Date.now()}@groupcup.internal`,
      password: "GroupCup2026!",
    }),
  });
  assert.equal(replayRes.status, 409, "Replay attack rejected with 409 Conflict");
  console.log("  ✓ Replay attempt blocked — single-use cryptographic token security verified");

  // 6. Test Invitation Revocation
  console.log("\n[6/6] Testing Invitation Revocation...");
  const revokeInviteRes = await fetch(`${BASE_URL}/api/admin/invitations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: admin.cookie,
      Authorization: `Bearer ${admin.token}`,
    },
    body: JSON.stringify({
      intendedName: "BadActor",
      expiresInDays: 1,
    }),
  });
  const revokeInviteData = await revokeInviteRes.json();
  const badToken = revokeInviteData.inviteUrl.split("/join/")[1];

  const revokeActionRes = await fetch(`${BASE_URL}/api/admin/invitations/revoke`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: admin.cookie,
      Authorization: `Bearer ${admin.token}`,
    },
    body: JSON.stringify({
      invitationId: revokeInviteData.invitationId,
      reason: "Suspicious activity detected prior to onboarding",
    }),
  });
  assert.equal(revokeActionRes.status, 200, "Revoke action 200");

  const tryRedeemRevoked = await fetch(`${BASE_URL}/api/auth/redeem-invitation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: badToken,
      email: `bad_${Date.now()}@groupcup.internal`,
      password: "GroupCup2026!",
    }),
  });
  assert.equal(tryRedeemRevoked.status, 409, "Revoked token rejected with 409");
  console.log("  ✓ Revocation confirmed — revoked token unusable");

  console.log("\n==================================================");
  console.log("🎉 ALL INVITATION & ONBOARDING AUDIT TESTS PASSED!");
  console.log("==================================================");
}

runInvitationsE2E().catch((err) => {
  console.error("❌ Invitations E2E Failed:", err);
  process.exit(1);
});
