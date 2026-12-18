// Durasi video YouTube lewat YouTube Data API v3 resmi (videos.list, part=contentDetails).
// API key diambil dari env YOUTUBE_API_KEY di Vercel; tanpa key -> { seconds: null }
// dan halaman memakai isian Durasi dari admin. Di-cache CDN 7 hari per id.
function isoToSeconds(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || "");
  return m ? (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0) : null;
}

module.exports = async function handler(req, res) {
  const id = String(req.query.id || "");
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { res.status(400).json({ error: "id" }); return; }
  const key = process.env.YOUTUBE_API_KEY;
  let seconds = null;
  if (key) {
    try {
      const r = await fetch("https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=" + id + "&key=" + encodeURIComponent(key));
      if (r.ok) {
        const j = await r.json();
        seconds = isoToSeconds(j.items && j.items[0] && j.items[0].contentDetails && j.items[0].contentDetails.duration) || null;
      }
    } catch (_) { /* jaringan gagal: kembalikan null, jangan 500 */ }
  }
  res.setHeader("Cache-Control", seconds
    ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000"
    : "public, max-age=60, s-maxage=600");
  res.status(200).json({ id, seconds });
};

module.exports.isoToSeconds = isoToSeconds;
