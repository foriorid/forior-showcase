// Cek foto yang file-nya kosong (0 byte) / hilang di Firebase Storage.
// Dipakai panel admin untuk memberi notifikasi foto yang perlu di-upload ulang.
const { fetchAllProjects } = require("./_firestore");

async function isBroken(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { method: "HEAD" });
      if (r.status === 404) return true;
      if (!r.ok) continue;
      const len = r.headers.get("x-goog-stored-content-length") || r.headers.get("content-length");
      return len === "0";
    } catch (_) { /* coba lagi */ }
  }
  return false; // jangan beri peringatan palsu kalau jaringan bermasalah
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

module.exports = async function handler(req, res) {
  try {
    const docs = await fetchAllProjects();
    const checks = [];
    for (const p of docs) {
      const urls = [p.image].concat(Array.isArray(p.gallery) ? p.gallery : []);
      urls.forEach((url, idx) => {
        if (typeof url === "string" && url.startsWith("https://firebasestorage.googleapis.com/")) {
          checks.push({ p, idx, url });
        }
      });
    }
    const results = await mapLimit(checks, 48, c => isBroken(c.url));
    const byId = new Map();
    checks.forEach((c, k) => {
      if (!results[k]) return;
      if (!byId.has(c.p.id)) byId.set(c.p.id, { id: c.p.id, title: c.p.title || "(tanpa judul)", type: c.p.type || "foto", items: [] });
      byId.get(c.p.id).items.push({ index: c.idx, label: c.idx === 0 ? "cover" : "galeri #" + c.idx, url: c.url });
    });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(JSON.stringify({ checked: checks.length, projects: [...byId.values()] }));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "upstream", message: String(e && e.message || e) });
  }
};
