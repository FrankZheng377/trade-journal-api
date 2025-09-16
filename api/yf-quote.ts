// /api/yf-quote.ts  (Vercel Serverless Function)
import type { VercelRequest, VercelResponse } from "@vercel/node";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");

  const symbol = String(req.query.symbol || "").trim();
  if (!symbol) return res.status(400).json({ error: "missing symbol" });

  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(
    symbol
  )}`;

  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    const j = await r.json();

    const q = j?.quoteResponse?.result?.[0];
    if (!q) return res.status(404).json({ error: "no quote" });

    return res.json({
      symbol: q.symbol,
      exchange: q.fullExchangeName,
      currency: q.currency,
      regularMarketPrice: q.regularMarketPrice ?? null,
      regularMarketTime: q.regularMarketTime ?? null,
      postMarketPrice: q.postMarketPrice ?? null,
      postMarketChange: q.postMarketChange ?? null,
      postMarketChangePercent: q.postMarketChangePercent ?? null,
      postMarketTime: q.postMarketTime ?? null,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || String(e) });
  }
}
