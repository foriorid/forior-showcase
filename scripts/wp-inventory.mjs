// Inventaris konten WordPress dari file export WXR (wp-admin > Tools > Export > All content).
// Pemakaian: node scripts/wp-inventory.mjs <export.xml> <folder-output>
// Hasil (ditulis ke folder-output, JANGAN di dalam repo karena repo publik):
//   inventory.csv   semua konten + usulan tujuan di showcase
//   media.csv       semua file media (attachment)
//   redirects.json  draf redirect 301 (format vercel.json) untuk konten publik
//   summary.md      ringkasan jumlah per jenis & status
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [, , src, outDir] = process.argv;
if (!src || !outDir) { console.error("Pakai: node scripts/wp-inventory.mjs <export.xml> <folder-output>"); process.exit(1); }

const xml = readFileSync(src, "utf8");
const unwrap = s => (s ?? "").replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1").trim();
const tag = (block, name) => { const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`)); return m ? unwrap(m[1]) : ""; };
const decode = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");

const siteUrl = tag(xml, "wp:base_site_url") || tag(xml.split("<item>")[0], "link");
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
  const b = m[1];
  const meta = {};
  for (const pm of b.matchAll(/<wp:postmeta>([\s\S]*?)<\/wp:postmeta>/g)) meta[tag(pm[1], "wp:meta_key")] = tag(pm[1], "wp:meta_value");
  const terms = [...b.matchAll(/<category domain="([^"]+)" nicename="([^"]+)">([\s\S]*?)<\/category>/g)].map(t => ({ tax: t[1], slug: t[2], name: decode(unwrap(t[3])) }));
  return {
    id: tag(b, "wp:post_id"), type: tag(b, "wp:post_type"), status: tag(b, "wp:status"),
    title: decode(tag(b, "title")), slug: tag(b, "wp:post_name"), link: tag(b, "link"),
    date: tag(b, "wp:post_date"), parent: tag(b, "wp:post_parent"),
    attachmentUrl: tag(b, "wp:attachment_url"), content: tag(b, "content:encoded"), meta, terms
  };
});

// Jenis internal WordPress/plugin yang tidak tampil sebagai halaman publik.
const INTERNAL = new Set(["nav_menu_item", "revision", "custom_css", "customize_changeset", "oembed_cache", "user_request",
  "wp_block", "wp_template", "wp_template_part", "wp_global_styles", "wp_navigation", "wp_font_family", "wp_font_face",
  "elementor_library", "e-landing-page", "elementor_snippet", "elementor_font", "elementor_icons", "acf-field-group", "acf-field",
  "acf-post-type", "acf-taxonomy", "acf-ui-options-page", "rank_math_schema", "fluentform", "shop_order", "wpcf7_contact_form"]);

const pathOf = it => { try { const u = new URL(it.link); return decodeURIComponent(u.pathname); } catch { return it.link || ""; } };
const attachments = new Map(items.filter(i => i.type === "attachment").map(i => [i.id, i]));
const imgsIn = html => [...(html || "").matchAll(/(?:src|href)="([^"]+\.(?:jpe?g|png|webp|gif|avif))"/gi)].map(m => m[1]);

function proposal(it) {
  if (INTERNAL.has(it.type)) return ["lewati", "data internal WordPress/plugin"];
  if (it.type === "attachment") return ["media", "lihat media.csv"];
  if (it.status !== "publish") return ["arsip", `status ${it.status}, tidak tampil publik`];
  if (it.type === "page") return pathOf(it) === "/" ? ["beranda", "dibandingkan dengan beranda showcase"] : ["buat ulang halaman", pathOf(it)];
  if (it.type === "post") return ["blog (menunggu keputusan)", "/blog/" + it.slug];
  return ["impor sebagai proyek (Draft)", "/foto/" + it.slug];
}

const csv = rows => rows.map(r => r.map(v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n") + "\n";
const acfOf = meta => Object.entries(meta).filter(([k]) => !k.startsWith("_") && !k.startsWith("rank_math") && !k.startsWith("elementor")).map(([k, v]) => `${k}=${v.length > 80 ? v.slice(0, 80) + "…" : v}`).join(" | ");

const rows = [["id", "jenis", "status", "judul", "url_lama", "tanggal", "kategori/tag", "seo_title", "seo_desc", "jumlah_gambar", "isian_acf", "usulan", "tujuan/keterangan"]];
const redirects = [];
for (const it of items.filter(i => i.type !== "attachment")) {
  const [act, dest] = proposal(it);
  const gallery = Object.values(it.meta).flatMap(v => /^a:\d+:\{/.test(v) ? [...v.matchAll(/s:\d+:"(\d+)"/g)].map(m => m[1]).filter(id => attachments.has(id)) : []);
  const ids = it.meta._thumbnail_id && attachments.has(it.meta._thumbnail_id) ? [it.meta._thumbnail_id, ...gallery] : gallery;
  const images = new Set([...ids.map(id => attachments.get(id).attachmentUrl), ...imgsIn(it.content)]);
  rows.push([it.id, it.type, it.status, it.title, pathOf(it), it.date, it.terms.map(t => t.name).join("; "),
    it.meta.rank_math_title || "", it.meta.rank_math_description || "", images.size,
    acfOf(it.meta), act, dest]);
  const from = pathOf(it).replace(/\/$/, "");
  if (it.status === "publish" && dest.startsWith("/") && from && from !== dest.replace(/\/$/, ""))
    redirects.push({ source: from, destination: dest, permanent: true });
}

const media = [["id", "judul", "url", "parent_id", "tanggal"], ...[...attachments.values()].map(a => [a.id, a.title, a.attachmentUrl, a.parent, a.date])];

const count = {};
for (const it of items) { const k = `${it.type} (${it.status})`; count[k] = (count[k] || 0) + 1; }
const byAct = {};
for (const r of rows.slice(1)) byAct[r[11]] = (byAct[r[11]] || 0) + 1;
const summary = `# Inventaris ${siteUrl}\n\nTotal item di export: ${items.length}\n\n## Per jenis & status\n\n| Jenis (status) | Jumlah |\n|---|---|\n` +
  Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join("\n") +
  `\n\n## Usulan tindakan\n\n| Usulan | Jumlah |\n|---|---|\n` + Object.entries(byAct).map(([k, v]) => `| ${k} | ${v} |`).join("\n") +
  `\n\nMedia: ${attachments.size} file · Draf redirect: ${redirects.length}\n`;

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "inventory.csv"), "\ufeff" + csv(rows));
writeFileSync(join(outDir, "media.csv"), "\ufeff" + csv(media));
writeFileSync(join(outDir, "redirects.json"), JSON.stringify({ redirects }, null, 2));
writeFileSync(join(outDir, "summary.md"), summary);
console.log(summary);
