# Group Cup — Administrator Operations Runbook & Platform Manual

This runbook provides complete operational guidance for hosting cheat-resistant trivia tournaments, managing player invitations, configuring blueprint pools, monitoring live matches, and handling dispute resolutions.

---

## 1. Access Control & Invitation Management

### Creating Invitations
1. Navigate to `/admin/invitations`.
2. Generate single-use invitation tokens with a designated role (`PLAYER` or `ADMIN`).
3. Share the unique join URL (`/join/[token]`) with the player.
4. When redeemed, the token is consumed immediately and securely bound to the player's account.

### Revoking Unclaimed Invitations
* Unclaimed tokens can be revoked at any time from the Invitations panel prior to redemption.

---

## 2. Question Bank & Pool Depth Calibration

Group Cup uses **Equivalence Pools** to eliminate cheating while ensuring perfect competitive fairness:
* Every question belongs to an **Equivalence Group** with a standardized category and target difficulty.
* **Pool Depth Rule**: Every equivalence group assigned to a tournament slot **MUST contain $\ge 2$ active questions**.

### Managing Questions
1. Navigate to `/admin/questions`.
2. Click **New Question** to add question variants to an equivalence group.
3. Review the **Performance Analytics** tab to inspect:
   - Times served vs accuracy percentages.
   - Average player response speed (ms).
   - Difficulty calibration flags (`BALANCED`, `TOO_HARD`, `TOO_EASY`).

---

## 3. Authoring & Scheduling Tournaments

### Step 1: Create Tournament Draft
1. Navigate to `/admin/tournaments/new`.
2. Configure tournament details:
   - **Tournament Title** & **Season**.
   - **Opening Datetime** (`opens_at`): When competitors can begin attempts.
   - **Latest Start Datetime** (`latest_start_at`): Final moment to start.
   - **Closing Datetime** (`closes_at`): Hard deadline for all in-progress attempts.
   - **Results Release Datetime** (`results_release_at`): Scheduled time for automated standings reveal.
   - **Question Count** & **Attempt Duration Limit**.
3. Submit to create the draft. You will automatically transition to the **Visual Blueprint Slot Builder**.

### Step 2: Configure Blueprint Slots
1. Under `/admin/tournaments/[id]/blueprint`:
   - Map each slot (1 to $N$) to an equivalence group.
   - Verify that all slots display the green **"Pool Healthy"** badge ($\ge 2$ active questions).
   - Adjust per-question timers (e.g. 10s to 30s) using the slider.
2. Click **Save Blueprint**.
3. When all slots are valid, click **Publish Tournament**.

---

## 4. Live Operations & Dispute Management Console

Navigate to `/admin/disputes` or `/admin/tournaments/[id]/console` during live tournament windows.

### Live Telemetry & Anti-Cheat Auditing
* The console displays all player attempts with real-time status and Fair Play infraction counts.
* **Monitored Telemetry Events**:
  - `VISIBILITY_HIDDEN`: Tab switched or browser minimized.
  - `WINDOW_BLUR`: Focused outside the tournament application.
  - `FULLSCREEN_EXIT`: Fullscreen exited mid-attempt.
  - `DEVTOOLS_OPENED`: Developer tools or inspect shortcuts triggered.
  - `COPY_PASTE_ATTEMPT`: Clipboard copy/cut blocked.

### Dispute Actions
1. **Manual Score Adjustment**:
   - Click **Adjust** next to an attempt.
   - Enter positive or negative point delta with a mandatory audit reason.
2. **Disqualify Attempt**:
   - Click **Disqualify** to immediately invalidate a fraudulent attempt.
3. **Emergency Force Close**:
   - If an unexpected outage or schedule change occurs, use **Force Close** to auto-expire remaining attempts.
4. **Release / Withhold Results**:
   - **Release Results**: Make standings visible immediately once the tournament closes.
   - **Withhold Results**: Temporarily lock standings if a dispute investigation is ongoing.

---

## 5. Data Export

Administrators can download CSV files formatted with UTF-8 BOM encoding for Excel/Google Sheets:
* **Tournament Standings**: Downloaded from `/tournament/standings`.
* **Season Championship**: Downloaded from `/season/standings`.
* **Dispute & Audit Log**: Downloaded from `/admin/disputes`.
* **Question Analytics**: Downloaded from `/admin/questions`.
