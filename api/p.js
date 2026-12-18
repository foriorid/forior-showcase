// Halaman /foto/<slug>, /video/<slug>, /sosmed/<slug> & /drone/<slug> untuk crawler (WhatsApp, Discord, Google): index.html yang sama,
// tapi judul, deskripsi & foto preview (Open Graph) diisi sesuai proyek di server.
const fs = require("fs");
const path = require("path");

const SITE = "https://showcase.forior.id";
let TEMPLATE = null;

// Harus identik dengan slugifyTitle() di index.html agar URL cocok.
function slugifyTitle(s) {
  return (s || "").toString().toLowerCase().trim()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}
// Harus identik dengan detailKind()/detailSlug() di index.html: judul kembar diberi akhiran 4 karakter id.
function detailKind(p) { return !p ? null : p.type === "video" ? "video" : p.type === "reels" ? "sosmed" : p.type === "drone" ? "drone" : null; }
function detailSlug(p, list) {
  const k = detailKind(p), s = slugifyTitle(p.title);
  const dup = list.some(o => o.id !== p.id && detailKind(o) === k && slugifyTitle(o.title) === s);
  return dup ? s + "-" + String(p.id).slice(-4).toLowerCase() : s;
}
const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Ganti nilai content="..." pada tag meta tertentu (atau href canonical).
function setMeta(html, attr, name, val) {
  const re = new RegExp('(<meta\\s+' + attr + '="' + name.replace(/[:.]/g, "\\$&") + '"\\s+content=")[^"]*(")');
  return html.replace(re, (_, a, b) => a + esc(val) + b);
}

function render(html, p, slug, kind) {
  kind = kind || "foto";
  const loc = p.location || "Indonesia";
  const cats = Array.isArray(p.categories) && p.categories.length ? p.categories.join(", ") : (p.category || "");
  const count = 1 + (Array.isArray(p.gallery) ? p.gallery.length : 0);
  const url = SITE + "/" + kind + "/" + slug;
  const cap = p.caption && p.caption.trim() ? p.caption.trim().replace(/\s+/g, " ").slice(0, 180) : "";
  const what = kind === "video" ? "Video sinematik" : kind === "drone" ? (/youtu|\.mp4/i.test(p.link || "") ? "Video drone" : "Foto drone") : "Konten sosial media";
  const title = p.title + " — " + loc + " | " + (kind === "foto" ? "" : what + " ") + "FORIOR";
  const desc = kind === "foto"
    ? (cap ? cap + " · " : "") + count + " foto " + (cats ? cats + " " : "") + "di " + loc + " oleh FORIOR — fotografi properti, interior & arsitektur."
    : (cap ? cap + " · " : "") + what + " " + p.title + " di " + loc + " oleh FORIOR — video & konten properti.";
  let image = p.image && /^https?:\/\//.test(p.image) ? p.image : SITE + (p.image || "/og-cover.png");
  // Versi kecil (≈100KB) dari optimizer Vercel: WhatsApp menolak gambar preview yang terlalu besar.
  if (/^https:\/\/firebasestorage\.googleapis\.com\//.test(image)) image = SITE + "/_vercel/image?url=" + encodeURIComponent(image) + "&w=1080&q=75";

  html = html.replace(/<title>[^<]*<\/title>/, "<title>" + esc(title) + "</title>");
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, (_, a, b) => a + esc(url) + b);
  html = setMeta(html, "name", "description", desc);
  html = setMeta(html, "property", "og:type", "article");
  html = setMeta(html, "property", "og:url", url);
  html = setMeta(html, "property", "og:title", title);
  html = setMeta(html, "property", "og:description", desc);
  html = setMeta(html, "property", "og:image", image);
  html = setMeta(html, "property", "og:image:alt", p.title);
  // Ukuran foto proyek tidak selalu 1200x630: hapus agar crawler membaca ukuran aslinya.
  html = html.replace(/\s*<meta property="og:image:(width|height)" content="[^"]*"\s*\/?>/g, "");
  html = setMeta(html, "name", "twitter:title", title);
  html = setMeta(html, "name", "twitter:description", desc);
  html = setMeta(html, "name", "twitter:image", image);
  return html;
}

module.exports = async function handler(req, res) {
  if (!TEMPLATE) TEMPLATE = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  const slug = slugifyTitle(String(req.query.slug || ""));
  const kind = ["video", "sosmed", "drone"].includes(req.query.kind) ? req.query.kind : "foto";
  let html = TEMPLATE;
  try {
    // Daftar ringan yang sudah di-cache CDN (lebih cepat daripada membaca Firestore langsung).
    const r = await fetch(SITE + "/api/projects");
    if (r.ok) {
      const list = await r.json();
      const p = kind === "foto"
        ? list.find(x => (!x.type || x.type === "foto") && slugifyTitle(x.title) === slug)
        : list.find(x => detailKind(x) === kind && detailSlug(x, list) === slug);
      if (p) html = render(html, p, slug, kind);
    }
  } catch (_) { /* gagal ambil data: tetap sajikan halaman dengan meta default */ }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=86400");
  res.status(200).send(html);
};

module.exports.render = render;
module.exports.slugifyTitle = slugifyTitle;
module.exports.detailSlug = detailSlug;
module.exports.detailKind = detailKind;
