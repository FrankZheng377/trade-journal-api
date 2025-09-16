// /api/yf-close.ts  (Vercel Serverless Function)
import type { VercelRequest, VercelResponse } from "@vercel/node";

function ymd(d: Date) {
  return d.toISOString().slice(0, 10);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");

  const symbol = String(req.query.symbol || "").trim();
  const date = String(req.query.date || "").trim(); // YYYY-MM-DD
  if (!symbol || !date)
    return res.status(400).json({ error: "missing symbol/date" });

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=3mo&includePrePost=true`;

  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    const j = await r.json();

    const result = j?.chart?.result?.[0];
    if (!result) return res.status(404).json({ error: "no chart" });

    const ts: number[] = result.timestamp || [];
    const closes: (number | null)[] =
      result.indicators?.quote?.[0]?.close || [];

    const map: Record<string, number> = {};
    for (let i = 0; i < ts.length; i++) {
      const d = new Date(ts[i] * 1000);
      const key = ymd(d); // 簡化處理時區
      const c = closes[i];
      if (c != null) map[key] = c;
    }

    let target = date;
    // 最多往前找 10 天
    for (let i = 0; i < 10 && !map[target]; i++) {
      const d = new Date(target + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() - 1);
      target = ymd(d);
    }

    const close = map[target] ?? null;
    return res.json({
      symbol,
      dateRequested: date,
      dateMatched: close ? target : null,
      close,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || String(e) });
  }
}
