# 🚀 Group Cup — Production Deployment Guide

This guide details the step-by-step procedure to deploy **Group Cup** to production using **Supabase Cloud (PostgreSQL + Auth)** and **Vercel (Next.js hosting)** on the free tier (10–15 private players).

---

## 📋 Architectural Overview

* **Frontend & Backend**: Next.js App Router (TypeScript, Tailwind CSS) deployed on Vercel.
* **Database & Auth**: Supabase Cloud (Managed PostgreSQL with schemas `private` and `api`, GoTrue Auth).
* **Access Model**: Private invitation-only platform with public signups disabled.
* **Cost**: **$0.00 / month** (100% within free limits of Vercel & Supabase).

---

## Part 1: Supabase Cloud Database & Auth Setup

### Step 1: Create a Supabase Project
1. Log into [supabase.com](https://supabase.com) and click **New project**.
2. Select your region (e.g. `Frankfurt (eu-central-1)` or closest to your player group).
3. Set a strong database password and save it securely.

### Step 2: Configure Authentication Settings
In the Supabase Dashboard:
1. Navigate to **Authentication** ➔ **Providers** ➔ **Email**:
   * **Enable Email provider**: `ON`
   * **Confirm email**: `OFF` (invitation redemption verifies ownership directly)
   * **Secure email change**: `ON`
2. Navigate to **Authentication** ➔ **Settings**:
   * **Allow new users to sign up**: `OFF` (Disables public registration — new users will be provisioned exclusively via server-side invitation token redemption).

### Step 3: Run Database Migrations
In the Supabase Dashboard, open **SQL Editor** ➔ **New query**:
1. Run all migration scripts in order from `supabase/migrations/`:
   * `20260827000100_phase_1_identity_foundation.sql`
   * `20260827000200_phase_2_tournaments_questions.sql`
   * `20260830000300_phase_3_invitations_lobby.sql`
   * `20260830000400_phase_4_gameplay.sql`
   * `20260830000500_phase_5_scoring_standings.sql`
   * `20260831000600_phase_6_season_profile.sql`
   * `20260831000700_phase_7_blueprint_and_disputes.sql`
   * `20260831000800_phase_8_analytics_and_realtime.sql`
2. Run `supabase/seed.sql` to seed the initial Season 1 and initial question taxonomy pools.

### Step 4: Provision Initial Platform Owner Account
In **SQL Editor**, execute the following SQL script to create your owner account (replace with your desired email and password):

```sql
-- 1. Create Owner User in GoTrue Auth
insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token
) values (
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  'owner@yourdomain.com', -- YOUR EMAIL
  crypt('YourSuperSecurePassword2026!', gen_salt('bf')), -- YOUR PASSWORD
  clock_timestamp(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Platform Owner","role":"OWNER"}'::jsonb,
  clock_timestamp(),
  clock_timestamp(),
  '',
  ''
)
on conflict (email) do nothing;

-- 2. Link User Profile in private.profiles
insert into private.profiles (user_id, display_name, email, role)
select id, 'Platform Owner', lower(email), 'OWNER'
from auth.users
where email = 'owner@yourdomain.com'
on conflict (user_id) do update
set role = 'OWNER', display_name = 'Platform Owner';
```

---

## Part 2: Vercel Hosting Deployment

### Step 1: Connect Repository to Vercel
1. Push your repository to GitHub / GitLab.
2. In [vercel.com](https://vercel.com), click **Add New** ➔ **Project**.
3. Import your `GROUP TOURNAMENT` repository.
4. Framework Preset: **Next.js**.

### Step 2: Set Environment Variables
In Vercel's **Environment Variables** section, configure the following:

| Key | Example Value | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://your-ref.supabase.co` | Your Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `eyJhbGciOi...` | Supabase Public Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJhbGciOi...` | Supabase Service Role Secret Key |
| `APP_ORIGIN` | `https://groupcup.vercel.app` | Production domain (no trailing slash) |

> ⚠️ **Important**: Ensure `SUPABASE_SERVICE_ROLE_KEY` does **NOT** have a `NEXT_PUBLIC_` prefix so it is strictly kept on the server.

### Step 3: Deploy
1. Click **Deploy**.
2. Vercel will compile the Next.js production build (`next build`) and deploy 54 routes.

---

## Part 3: Post-Deployment Verification Checklist

Once deployed, perform this 5-minute sanity check:

1. **Owner Sign-in**: Visit `https://your-domain/login` and log in with your Owner credentials.
2. **Taxonomy & Questions**: Visit `/admin/questions` and verify that categories and equivalence groups load.
3. **Generate Player Invitation**:
   * Visit `/admin/invitations`
   * Click **Create Invitation** for a player (e.g. "Ahmet", 7 days)
   * Copy the generated invite link (`https://your-domain/join/[token]`).
4. **Redeem Invitation in Incognito**:
   * Open the link in a private/incognito window
   * Enter email & password to complete registration
   * Confirm automatic login into the player lobby (`/tournaments`).
5. **Create & Play Live Cup**:
   * Owner creates a tournament at `/admin/tournaments/new`
   * Configures 4 blueprint slots at `/admin/tournaments/[id]/blueprint`
   * Publishes tournament ➔ Player plays all 4 questions
   * Owner force-closes & releases results ➔ Verify rankings on `/season/standings`.
