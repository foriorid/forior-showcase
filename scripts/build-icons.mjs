// Bundles only the lucide icons index.html actually names into lucide-icons.js.
// Run after adding a new icon: npm run build:icons
import { readFileSync, writeFileSync } from "node:fs";
import * as all from "lucide";
import { build } from "esbuild";

const html = readFileSync("index.html", "utf8");
const pascal = s => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
// Every quoted kebab token is a candidate, so names built in JS (`${icon}`) are covered too.
const names = [...new Set([...html.matchAll(/["'`]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)["'`]/g)].map(m => pascal(m[1])))]
  .filter(n => Array.isArray(all[n])).sort();
const entry = `import { createIcons, ${names.join(", ")} } from "lucide";
const icons = { ${names.join(", ")} };
window.lucide = { createIcons: (o = {}) => createIcons({ ...o, icons }) };`;
await build({ stdin: { contents: entry, resolveDir: process.cwd() }, bundle: true, minify: true, format: "iife", outfile: "lucide-icons.js" });
console.log(names.length + " icons");
