import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "mirror", "public");

const requiredRoomRoutes = [
  "/room/bedside",
  "/room/desk",
  "/room/window",
  "/room/rug",
  "/room/drawer",
  "/room/record-player",
];

const requiredFiles = [
  "index.html",
  "about/index.html",
  ...requiredRoomRoutes.map((route) => `${route.slice(1)}/index.html`),
  "icon/favicon.svg",
  "icon/site.webmanifest",
  "xiaoman-site.css",
  "xiaoman-site.js",
];

const htmlFiles = requiredFiles.filter((file) => file.endsWith(".html"));
const textResourceExtensions = new Set([".css", ".html", ".js", ".json", ".svg", ".webmanifest"]);
const requiredRoutes = ["/", "/about", ...requiredRoomRoutes];
const forbiddenHtmlText = ["Spencer", "spencergabor", "_nuxt", "sanity", "http://", "https://"];
const forbiddenPublicText = ["Spencer", "Gabor", "SpencerGab", "spencergabor", "CONTACT"];
const forbiddenPublicPaths = [
  "_nuxt",
  "assets/mux",
  "assets/sanity",
  "icon/apple-touch-icon.png",
  "icon/favicon-96x96.png",
  "icon/favicon.ico",
  "reference-spencer-home-full.png",
  "spencer-head-animation.json",
];

const requiredText = {
  "index.html": ["中国留宿生", "国家级身份证持有者", "小房间地图", "生活碎片"],
  "about/index.html": ["关于小满", "国家级身份证持有者", "最近在做", "小房间入口"],
  "room/bedside/index.html": ["床头", "最近的我"],
  "room/desk/index.html": ["书桌", "个人网站", "AI 自媒体"],
  "room/window/index.html": ["窗边", "旅行", "看海"],
  "room/rug/index.html": ["地毯", "汤圆", "房间"],
  "room/drawer/index.html": ["抽屉", "大理义工", "深圳"],
  "room/record-player/index.html": ["留声机", "唱歌", "尤克里里"],
};

const failures = [];

async function listHtmlFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listHtmlFiles(fullPath, relative)));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      files.push(relative);
    }
  }

  return files;
}

async function listPublicTextFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listPublicTextFiles(fullPath, relative)));
    } else if (entry.isFile()) {
      const extension = entry.name.includes(".") ? entry.name.slice(entry.name.lastIndexOf(".")) : "";
      if (textResourceExtensions.has(extension)) files.push(relative);
    }
  }

  return files;
}

for (const file of requiredFiles) {
  const path = join(PUBLIC, file);
  if (!existsSync(path)) {
    failures.push(`Missing file: ${file}`);
    continue;
  }
  if (requiredText[file]) {
    const html = await readFile(path, "utf8");
    for (const text of requiredText[file]) {
      if (!html.includes(text)) failures.push(`${file} missing text: ${text}`);
    }
  }
}

for (const file of htmlFiles) {
  const path = join(PUBLIC, file);
  if (!existsSync(path)) continue;

  const html = await readFile(path, "utf8");
  const imageTags = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
  const videoTags = [...html.matchAll(/<video\b[^>]*>/g)].map((match) => match[0]);

  for (const text of forbiddenHtmlText) {
    if (html.includes(text)) failures.push(`${file} contains forbidden legacy/external text: ${text}`);
  }
  for (const match of html.matchAll(/(?:src|href)="(\/assets\/xiaoman\/[^"]+)"/g)) {
    const assetPath = join(PUBLIC, match[1]);
    if (!existsSync(assetPath)) failures.push(`${file} references missing asset: ${match[1]}`);
  }
  for (const tag of imageTags) {
    if (!tag.includes('loading="lazy"')) failures.push(`${file} image missing lazy loading: ${tag}`);
    if (!tag.includes('decoding="async"')) failures.push(`${file} image missing async decoding: ${tag}`);
  }
  for (const tag of videoTags) {
    for (const attr of ["data-xm-video", "autoplay", "muted", "loop", "playsinline"]) {
      if (!tag.includes(attr)) failures.push(`${file} video missing ${attr}: ${tag}`);
    }
    if (tag.includes("preload=")) failures.push(`${file} video should not force preload: ${tag}`);
  }
}

const expectedHtmlFiles = new Set(htmlFiles);
for (const file of await listHtmlFiles(PUBLIC)) {
  if (!expectedHtmlFiles.has(file)) failures.push(`Unexpected legacy HTML file: ${file}`);
}

for (const file of await listPublicTextFiles(PUBLIC)) {
  const content = await readFile(join(PUBLIC, file), "utf8");
  for (const text of forbiddenPublicText) {
    if (content.includes(text)) failures.push(`${file} contains forbidden public legacy text: ${text}`);
  }
}

for (const publicPath of forbiddenPublicPaths) {
  if (existsSync(join(PUBLIC, publicPath))) failures.push(`Forbidden legacy public path exists: ${publicPath}`);
}

let manifestRoutes = [];
try {
  const manifest = JSON.parse(await readFile(join(ROOT, "mirror", "manifest.json"), "utf8"));
  if (Array.isArray(manifest.routes)) {
    manifestRoutes = manifest.routes;
  } else {
    failures.push("Manifest routes must be an array");
  }
} catch (error) {
  failures.push(`Unable to load manifest: ${error.message}`);
}

for (const route of requiredRoutes) {
  if (!manifestRoutes.includes(route)) {
    failures.push(`Manifest missing route: ${route}`);
  }
}

for (const route of manifestRoutes) {
  if (!requiredRoutes.includes(route)) {
    failures.push(`Manifest contains legacy route: ${route}`);
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Xiaoman smoke checks passed");
