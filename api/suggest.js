// Vercel serverless function. AI is for travel tips only, never for money.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const k = process.env.GEMINI_API_KEY;
  if (!k) return res.status(503).json({ error: "AI not configured" });
  const { place, from, mode, trip } = req.body || {};
  if (!place || String(place).length > 80)
    return res.status(400).json({ error: "bad place" });
  const prompt = `Trip "${String(trip || "").slice(0, 60)}". Plain-text travel tips for ${place}${from ? ` (arriving from ${String(from).slice(0, 60)} by ${String(mode).slice(0, 10)})` : ""}. Max 90 words, exactly 3 lines starting with "Travel:" (approx travel time and tip), "See:" (3 places), "Eat:" (3 local foods).`;
  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-2.5-flash"}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": k },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      },
    );
    const j = await r.json(),
      text = j.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw 0;
    res.status(200).json({ text: text.trim() });
  } catch {
    res.status(502).json({ error: "AI failed" });
  }
}
