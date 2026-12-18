// Durasi video YouTube tanpa API key: baca "lengthSeconds" dari halaman watch.
// Di-cache CDN 7 hari per id, jadi YouTube hanya dihubungi sesekali.
module.exports = async function handler(req, res) {
  const id = String(req.query.id || "");
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { res.status(400).json({ error: "id" }); return; }
  let seconds = null;
  try {
    const r = await fetch("https://www.youtube.com/watch?v=" + id + "&hl=en", {
      headers: { "Accept-Language": "en-US,en;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; showcase-bot)" }
    });
    if (r.ok) {
      const m = /"lengthSeconds":"(\d+)"/.exec(await r.text());
      if (m) seconds = Number(m[1]) || null;
    }
  } catch (_) { /* jaringan gagal: kembalikan null, jangan 500 */ }
  res.setHeader("Cache-Control", seconds
    ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000"
    : "public, max-age=300, s-maxage=3600");
  res.status(200).json({ id, seconds });
};
