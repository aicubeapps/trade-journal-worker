// ICT Trade Journal + BSE Trader — Cloudflare Worker
// Routes:
//   OPTIONS *                                        — CORS preflight
//   POST    /bse/dhan-proxy                          — Dhan API proxy
//   GET     /bse/upstox-ltp?keys=...                — Upstox LTP proxy
//   GET     /bse/upstox-search?query=...            — Upstox instrument search proxy
//   GET     /ff-calendar                             — Forex Factory weekly calendar
//   GET     /discord-messages?channel=ID&limit=25   — Discord channel messages
//   POST    /                                        — Gemini AI (asset_spec / profile_rules)
//
// Secrets (set in CF Dashboard → Worker → Settings → Variables → Add secret):
//   GEMINI_API_KEY  — Google AI Studio key
//   DISCORD_TOKEN   — Discord user token (optional)

const ALLOWED_ORIGINS = [
    'https://profit-tracker-35v.pages.dev',
    'https://stox-trader.pages.dev',
];

function getCorsHeaders(request) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
    return {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-dhan-token, x-upstox-token, Authorization',
    };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    // ── CORS preflight ────────────────────────────────────────────────────────
    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: getCorsHeaders(request) });
    }

    // ── POST /bse/dhan-proxy ──────────────────────────────────────────────────
    // Proxies Dhan API calls. Always passes Dhan's response through unchanged,
    // including error bodies like DH-1111 (no holdings/positions).
    if (pathname === '/bse/dhan-proxy' && request.method === 'POST') {
        const { endpoint } = await request.json();
        const dhanToken = request.headers.get('x-dhan-token');
        if (!dhanToken) {
            return new Response(JSON.stringify({ error: 'no_token' }), {
                status: 401, headers: getCorsHeaders(request)
            });
        }
        try {
            const resp = await fetch(`https://api.dhan.co${endpoint}`, {
                headers: { 'Accept': 'application/json', 'access-token': dhanToken }
            });
            const body = await resp.text();
            return new Response(body, {
                status: resp.status,
                headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
            });
        } catch (e) {
            return new Response(JSON.stringify({ error: 'dhan_unreachable', message: e.message }), {
                status: 502, headers: getCorsHeaders(request)
            });
        }
    }

    // ── GET /bse/upstox-ltp ───────────────────────────────────────────────────
    // Proxies Upstox LTP. Always returns a valid JSON body, even on errors.
    if (pathname === '/bse/upstox-ltp' && request.method === 'GET') {
        const keys = url.searchParams.get('keys');
        const upstoxToken = request.headers.get('x-upstox-token');

        if (!upstoxToken || !keys) {
            return new Response(JSON.stringify({ data: {} }), {
                status: 200, headers: getCorsHeaders(request)
            });
        }

        try {
            const resp = await fetch(
                `https://api.upstox.com/v3/market-quote/ltp?instrument_key=${encodeURIComponent(keys)}`,
                { headers: { 'Authorization': `Bearer ${upstoxToken}`, 'Accept': 'application/json' } }
            );

            if (!resp.ok) {
                console.error(`Upstox LTP error: ${resp.status}`);
                return new Response(JSON.stringify({ data: {}, upstox_error: resp.status }), {
                    status: 200,
                    headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
                });
            }

            const json = await resp.json();
            const data = {};
            Object.entries(json?.data || {}).forEach(([k, v]) => {
                data[k] = v?.last_price ?? null;
            });
            return new Response(JSON.stringify({ data }), {
                status: 200,
                headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
            });

        } catch (e) {
            console.error('Upstox LTP failed:', e.message);
            return new Response(JSON.stringify({ data: {}, error: e.message }), {
                status: 200,
                headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
            });
        }
    }

    // ── GET /bse/upstox-search ────────────────────────────────────────────────
    // Proxies Upstox instrument search. Returns [] on any error.
    if (pathname === '/bse/upstox-search' && request.method === 'GET') {
        const query = url.searchParams.get('query');
        const upstoxToken = request.headers.get('x-upstox-token');

        if (!upstoxToken || !query) {
            return new Response(JSON.stringify([]), {
                status: 200, headers: getCorsHeaders(request)
            });
        }

        try {
            const resp = await fetch(
                `https://api.upstox.com/v2/instruments/search?query=${encodeURIComponent(query)}&page_num=1&page_size=20`,
                { headers: { 'Authorization': `Bearer ${upstoxToken}`, 'Accept': 'application/json' } }
            );

            if (!resp.ok) {
                return new Response(JSON.stringify([]), {
                    status: 200, headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
                });
            }

            const json = await resp.json();
            const results = (json?.data || []).map(item => ({
                instrument_key: item.instrument_key,
                symbol: item.trading_symbol || item.short_name || item.name,
                name: item.company_name || item.name || item.trading_symbol,
                exchange: item.exchange || '',
                segment: item.segment || '',
            }));

            return new Response(JSON.stringify(results), {
                status: 200,
                headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
            });
        } catch (e) {
            console.error('Upstox search failed:', e.message);
            return new Response(JSON.stringify([]), {
                status: 200,
                headers: { ...getCorsHeaders(request), 'Content-Type': 'application/json' }
            });
        }
    }

    // ── GET /ff-calendar ──────────────────────────────────────────────────────
    if (request.method === 'GET' && pathname === '/ff-calendar') {
      try {
        const ffRes = await fetch(
          'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
          { headers: { 'Accept': 'application/json' } }
        );
        if (!ffRes.ok) throw new Error('FF upstream HTTP ' + ffRes.status);
        const text = await ffRes.text();
        if (text.trim().startsWith('<')) {
          return json(request, { error: 'FF rate limited — try again later' }, 429);
        }
        return new Response(text, {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
        });
      } catch (e) {
        return json(request, { error: 'FF calendar fetch failed', detail: e.message }, 502);
      }
    }

    // ── GET /discord-messages?channel=CHANNEL_ID&limit=25 ─────────────────────
    if (request.method === 'GET' && pathname === '/discord-messages') {
      if (!env.DISCORD_TOKEN) {
        return json(request, { error: 'DISCORD_TOKEN secret not configured on this Worker' }, 503);
      }
      const channelId = url.searchParams.get('channel');
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '25', 10), 50);
      if (!channelId || !/^\d+$/.test(channelId)) {
        return json(request, { error: 'Missing or invalid channel parameter' }, 400);
      }
      try {
        const dcRes = await fetch(
          `https://discord.com/api/v10/channels/${channelId}/messages?limit=${limit}`,
          {
            headers: {
              'Authorization': env.DISCORD_TOKEN,
              'Content-Type': 'application/json',
              'User-Agent': 'DiscordBot (trade-journal, 1.0)'
            }
          }
        );
        if (!dcRes.ok) {
          const errText = await dcRes.text();
          return json(
            request,
            { error: 'Discord API error', detail: errText, status: dcRes.status },
            dcRes.status
          );
        }
        const messages = await dcRes.json();
        const safe = messages.map(m => ({
          id: m.id,
          content: m.content,
          timestamp: m.timestamp,
          author: {
            username: m.author?.username || '',
            display_name: m.author?.global_name || m.author?.username || '',
            avatar: m.author?.avatar
              ? `https://cdn.discordapp.com/avatars/${m.author.id}/${m.author.avatar}.png`
              : null,
          },
          embeds: (m.embeds || []).map(e => ({
            title: e.title || null,
            description: e.description || null,
            url: e.url || null,
            color: e.color || null,
          })),
          attachments: (m.attachments || []).map(a => ({
            url: a.url,
            filename: a.filename,
            content_type: a.content_type,
          })),
        }));
        return new Response(JSON.stringify(safe), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
        });
      } catch (e) {
        return json(request, { error: 'Discord fetch failed', detail: e.message }, 502);
      }
    }

    // ── POST / — Gemini AI proxy ───────────────────────────────────────────────
    if (request.method !== 'POST') {
      return json(request, { error: 'Method not allowed' }, 405);
    }

    if (!env.GEMINI_API_KEY) {
      return json(request, { error: 'GEMINI_API_KEY secret not configured on this Worker' }, 503);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(request, { error: 'Invalid JSON body' }, 400);
    }

    const { firmName, accountType, mode, symbol, brokerContext } = body;

    if (mode === 'asset_spec') {
      if (!symbol) return json(request, { error: 'symbol is required for asset_spec mode' }, 400);
    } else if (mode === 'profile_rules') {
      if (!firmName) return json(request, { error: 'firmName is required for profile_rules mode' }, 400);
    } else {
      return json(request, { error: 'unknown mode: ' + mode }, 400);
    }

    const prompt = buildPrompt(mode, firmName, accountType, symbol, brokerContext);

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent?key=${env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2 }
        })
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return json(
        request,
        { error: 'Gemini request failed', detail: errText, status: geminiRes.status },
        502
      );
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const cleaned = rawText.replace(/```json|```/g, '').trim();

    let parsed;
    try { parsed = JSON.parse(cleaned); }
    catch {
      return json(request, { error: 'Could not parse Gemini response as JSON', raw: rawText }, 502);
    }

    return json(request, parsed, 200);
  }
};

// ── Prompt builder ─────────────────────────────────────────────────────────────

function buildPrompt(mode, firmName, accountType, symbol, brokerContext) {
  if (mode === 'profile_rules') {
    const isProp = brokerContext === 'prop';
    const entityLabel = isProp
      ? `prop firm "${firmName}", account type "${accountType || 'unspecified'}"`
      : `broker "${firmName}"`;
    return `Based on your knowledge, provide the full trading specification for ${entityLabel}.
Note: you do not have live web access — answer from what you know. Set source_confidence to "low" if uncertain.
Return ONLY valid JSON, no markdown, no preamble, matching EXACTLY this shape (use null for unknown values):
{
  "prop_rules": ${isProp ? `{
    "profit_target_pct": number|null,
    "drawdown_type": "static"|"trailing"|"trailing_to_be"|null,
    "drawdown_pct": number|null,
    "daily_loss_limit_pct": number|null,
    "daily_reset_utc_hour": number|null
  }` : 'null'},
  "asset_classes": {
    "forex":       { "commission_per_lot": number|null, "lot_size": number|null, "pip_size": number|null, "point_value_usd": number|null, "spread_type": "raw_plus_commission"|"spread_only"|null, "notes": string|null },
    "metals":      { "commission_per_lot": number|null, "lot_size_xau": number|null, "lot_size_xag": number|null, "pip_size_xau": number|null, "pip_size_xag": number|null, "point_value_xau_usd": number|null, "point_value_xag_usd": number|null, "notes": string|null },
    "indices":     { "commission_per_lot": number|null, "lot_size": number|null, "point_value_usd": number|null, "notes": string|null },
    "commodities": { "commission_per_lot": number|null, "lot_size": number|null, "point_value_usd": number|null, "notes": string|null }
  },
  "source_confidence": "high"|"low",
  "notes": string|null
}`;
  }

  if (mode === 'asset_spec') {
    return `Based on your knowledge, what is the standard contract specification for "${symbol}"${brokerContext ? ` on "${brokerContext}"` : ''}?
Return ONLY valid JSON, no markdown, no preamble:
{
  "contract_size": number|null,
  "quote_currency": string|null,
  "point_value_usd": number|null,
  "source_confidence": "high"|"low",
  "notes": string
}`;
  }

  return `Return ONLY this JSON: {"error": "unknown mode"}`;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function json(request, obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...getCorsHeaders(request) }
  });
}
