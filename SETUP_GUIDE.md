
# 🚀 Supabase Ticketing Setup Guide

Follow these steps to turn your demo into a real app.

## 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and sign in.
2. Create a **New Project**. Name it "Yilama Events" and set a secure database password.
3. Wait for the database to provision.

## 2. Run the SQL Schema
1. In your Supabase dashboard, go to the **SQL Editor** tab (left sidebar).
2. Click **New Query**.
3. Paste the entire content of `supabase_schema.sql` into the editor.
4. Click **Run**.
5. *Sanity Check:* Check the **Table Editor**; you should see `profiles`, `events`, and `tickets`.

## 3. Seed Initial Events (Optional)
You can manually add events in the **Table Editor** or use the app's "Create Event" feature after logging in as an organizer.

## 4. Get Your API Keys
1. Go to **Project Settings** > **API**.
2. Copy the `Project URL` and the `anon (public)` key.
3. Open `index.html` and find the `SUPABASE_CONFIG` block at the top of the script.
4. Paste your values there.

## 5. Enable Email Auth
1. Go to **Authentication** > **Providers**.
2. Ensure **Email** is enabled.
3. (Optional) Disable "Confirm Email" for faster testing, otherwise you'll need to click a link in your inbox.

## 6. Local Development
1. Since this is a single HTML file, you can run it using:
   - **VS Code:** Install "Live Server" extension, right-click `index.html`, and "Open with Live Server".
   - **Terminal:** Run `npx serve .` inside the folder.
2. The app must run on a local server (e.g., `http://localhost:5500`) for Supabase Auth to work correctly.

## 7. Deployment
1. **Vercel/Netlify:** Simply drag and drop your folder into their "Manual Deploy" section.
2. Remember to update the **Site URL** in Supabase **Authentication** > **URL Configuration** to your production URL.

---

### 🧪 End-to-End Test Plan
1. **Signup:** Click "Sign In" > "Create Account". Use a real email.
2. **Buy Ticket:** Go to Events, click "Get Tickets". After "Paying", go to **Wallet**.
3. **Transfer:** Open a ticket in the wallet, click "Transfer", enter a different email.
4. **Scan:** Log in as an **Organizer**. Use the scanner or "Manual Entry" to enter a `public_id` (found in your wallet ticket detail).
5. **Verify:** The app should show "Approved", and the ticket status in the Supabase `tickets` table should change to `used`.
