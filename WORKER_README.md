# ICT Trade Journal — Cloudflare Worker

This Worker powers the advanced features of the ICT Trade Journal and PnL Tracker:

| Feature | Route | Secret needed |
|---|---|---|
| Forex Factory economic calendar | `GET /ff-calendar` | None |
| Discord news feed | `GET /discord-messages` | `DISCORD_TOKEN` |
| PnL Tracker AI (broker profiles + asset specs) | `POST /` | `GEMINI_API_KEY` |

The journal works without this Worker. These three features show
"Needs additional configuration" until the Worker is set up.

---

## Deploy in 5 minutes (no CLI needed)

### Step 1 — Deploy to your Cloudflare account

Click the button below. You will be prompted to log into your
Cloudflare account. The Worker deploys automatically.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/aicubeapps/trade-journal-worker)

### Step 2 — Set your secrets

After deployment, go to:

**Cloudflare Dashboard → Workers & Pages → trade-journal-worker → Settings → Variables**

Add the following secrets by clicking **"Add variable"** and selecting **"Encrypt"**:

#### GEMINI_API_KEY (required for AI features)
1. Go to [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)
2. Sign in with a Google account
3. Click **"Create API key"**
4. Copy the key → paste as `GEMINI_API_KEY` secret

#### DISCORD_TOKEN (optional — only for Discord feed)
Your personal Discord user token. This is NOT a bot token.

To get it:
1. Open Discord in a browser (discord.com/app)
2. Open DevTools (F12) → Network tab
3. Click any channel
4. Find a request to `discord.com/api` → click it
5. Under **Request Headers** find `Authorization`
6. Copy that value → paste as `DISCORD_TOKEN` secret

> ⚠️ Keep your Discord token private. It gives access to your Discord account.
> The token lives only in your Worker secret — it is never sent to the browser.

Click **"Save and deploy"** after adding secrets.

### Step 3 — Get your Worker URL

After deployment your Worker URL will be:
```
https://trade-journal-worker.<your-cf-subdomain>.workers.dev
```

Find it under **Workers & Pages → trade-journal-worker → Overview**.

### Step 4 — Enter Worker URL in Journal Settings

1. Open your Trade Journal
2. Go to **Settings** → scroll to **CF Worker** section
3. Paste your Worker URL
4. Save — advanced features activate immediately

---

## Verify it's working

Open your browser and visit:
```
https://your-worker-url.workers.dev/ff-calendar
```

You should see a JSON response with this week's Forex Factory events.
If you see that — your Worker is live and the FF calendar will work in the journal.

---

## Features breakdown

### Forex Factory Calendar
Fetches `https://nfs.faireconomy.media/ff_calendar_thisweek.json` server-side.
FF blocks direct browser calls — this Worker proxies the request.
No secrets needed for this feature.

### Discord Feed
Reads messages from Discord channels you configure in Journal Settings.
Requires `DISCORD_TOKEN`. Without it the Discord page shows
"Needs additional configuration".

### PnL Tracker AI
Used by the PnL Tracker to auto-fill broker profiles and asset specs via Gemini AI.
Requires `GEMINI_API_KEY`. Uses `gemini-2.0-flash-lite` (free tier).
Without it the AI lookup buttons in PnL Tracker will not work.

### Journal AI Review
The journal's AI trade review feature (scoring daily trades and weekly bias)
calls Gemini **directly from the browser** using a key you enter in
Journal Settings → AI Review. It does **not** go through this Worker.
Get your free Gemini key at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).

---

## Updating the Worker

If a new version is released:
1. Go to your forked GitHub repo
2. Sync it with the upstream repo (GitHub → Sync fork button)
3. CF Pages will redeploy automatically

Or manually paste the updated `worker.js` into:
**CF Dashboard → Workers & Pages → trade-journal-worker → Edit code**

---

## Troubleshooting

**FF calendar not loading**
Visit `your-worker-url/ff-calendar` directly. If you see JSON — Worker is fine,
check your journal Settings has the correct Worker URL saved.

**Discord feed empty**
Check `DISCORD_TOKEN` is set correctly. Tokens expire if you change your
Discord password. Re-fetch and update the secret if needed.

**AI features not working in PnL Tracker**
Check `GEMINI_API_KEY` is set. Free tier has a daily request limit —
if you hit it, features resume the next day.

**CORS errors in browser console**
This should not happen with the current Worker — it accepts requests from any origin.
If you see CORS errors, verify the Worker URL in Settings has no trailing slash.

---

*ICT Trade Journal Worker — github.com/aicubeapps/trade-journal-worker*
