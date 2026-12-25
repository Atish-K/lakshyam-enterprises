#!/usr/bin/env node
/*
 * Builds the clean-URL pages of the site from templates/*.html and assets/js/data.js:
 *
 *   /                         home                 (index.html)
 *   /products/                all products
 *   /products/<category>/     one category or division
 *   /product/<id>/            product details
 *   /spare-parts/             all spare parts
 *   /spare-parts/<brand>/     one brand
 *   /about/  /contact/        company pages
 *   /404.html                 not-found page
 *   /sitemap.xml /robots.txt  for search engines
 *
 * Run it again after adding, removing or renaming products, categories or spare-part brands:
 *
 *   node tools/build-pages.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..");
const ctx = { window: {} };
vm.createContext(ctx);
for (const file of ["config.js", "data.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, "assets/js", file), "utf8"), ctx, { filename: file });
}
const S = ctx.window.SITE;
const C = ctx.window.CATALOG;

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const templates = {};
for (const name of ["home", "products", "product", "spare-parts", "about", "contact", "404"]) {
  templates[name] = fs.readFileSync(path.join(root, "templates", name + ".html"), "utf8");
}

// Adds ?v=<content hash> to each script and stylesheet so browsers fetch a changed file straight away
const versioned = (html) => html.replace(/(?:src|href)="(assets\/(?:js|css)\/[^"?]+)"/g, (tag, file) => {
  const text = fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
  return tag.replace(file, `${file}?v=${crypto.createHash("sha1").update(text).digest("hex").slice(0, 8)}`);
});
for (const name in templates) templates[name] = versioned(templates[name]);

// Only the folders this script creates are cleared before rebuilding
for (const dir of ["products", "product", "spare-parts", "about", "contact"]) {
  fs.rmSync(path.join(root, dir), { recursive: true, force: true });
}

const urls = [];
const abs = (p) => `${S.url}/${p}`;
const place = "Bangalore, India";
const jsonLd = (data) => `  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c")}</script>\n`;
const breadcrumb = (items) => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(p) }))
});
const company = {
  "@type": "LocalBusiness",
  name: S.name,
  description: S.tagline,
  url: abs(""),
  telephone: S.phone,
  email: S.email,
  image: abs("assets/img/products/ysm20.jpg"),
  address: { "@type": "PostalAddress", streetAddress: S.address.slice(0, 3).join(", "), addressLocality: "Bangalore", addressRegion: "Karnataka", postalCode: "560049", addressCountry: "IN" }
};

// Keywords, canonical address, link preview and structured data for one page
function seoTags(file, { title, description, keywords = [], image = "assets/img/products/ysm20.jpg", ld }) {
  if (file === "404.html") return '  <meta name="robots" content="noindex">\n';
  const url = abs(file.replace(/index\.html$/, ""));
  urls.push(url);
  const words = [...new Set([...keywords, S.name, "SMT equipment supplier in Bangalore"])].join(", ");
  return [
    `  <meta name="keywords" content="${esc(words)}">`,
    `  <link rel="canonical" href="${esc(url)}">`,
    '  <meta property="og:type" content="website">',
    `  <meta property="og:site_name" content="${esc(S.name)}">`,
    `  <meta property="og:title" content="${esc(title)}">`,
    `  <meta property="og:description" content="${esc(description)}">`,
    `  <meta property="og:url" content="${esc(url)}">`,
    `  <meta property="og:image" content="${esc(abs(image))}">`,
    '  <meta name="twitter:card" content="summary_large_image">'
  ].join("\n") + "\n" + (ld ? jsonLd(ld) : "");
}

let count = 0;
function page(file, template, { title, description, attrs = {}, ...seo }) {
  const dataAttrs = Object.entries(attrs).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");
  // <base href> points from the page's folder back to the site root, e.g. "../../" for product/<id>/index.html
  const depth = file.split("/").length - 1;
  const base = depth ? "../".repeat(depth) : "./";
  const html = templates[template]
    .replace("{{base}}", () => base)
    .replace("{{title}}", () => esc(title))
    .replace("{{description}}", () => esc(description))
    .replace("{{seo}}", () => seoTags(file, { title, description, ...seo }))
    .replace("{{attrs}}", () => dataAttrs);
  const out = path.join(root, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  count++;
}

const site = S.name;
page("index.html", "home", {
  title: `SMT Machines, Pick & Place, Nozzles & Feeders in Bangalore | ${site}`,
  description: `${site}, Bangalore — ${S.tagline.toLowerCase()}: pick-and-place machines, SMT production and inspection equipment, nozzles, feeders, spare parts and consumables.`,
  keywords: ["SMT machine", "SMT equipment India", "solder paste printer", "pick and place machine", "laser marking machine", "3D SPI", "AOI machine", "reflow oven", "SMT nozzles", "SMT feeders", "SMT spare parts"],
  ld: company
});

page("products/index.html", "products", {
  title: `SMT Machines & Products | ${site}, Bangalore`,
  description: "SMT and electronics assembly equipment, pick-and-place machines, inspection systems, nozzles, feeders, process tools and consumables."
});
for (const c of C.categories) {
  page(`products/${c.id}/index.html`, "products", {
    title: `${c.name} in ${place} | ${site}`,
    description: `${c.blurb} Supplied by ${site}, ${place}.`,
    keywords: [...c.keywords.split(", "), `${c.name} India`],
    image: (C.products.find((p) => p.cat === c.id && p.image) || {}).image,
    ld: breadcrumb([["Home", ""], ["Products", "products/"], [c.name, `products/${c.id}/`]]),
    attrs: { cat: c.id }
  });
}
for (const d of C.divisions) {
  page(`products/${d.id}/index.html`, "products", { title: `${d.name} | ${site}`, description: d.blurb, attrs: { div: d.id } });
}

for (const p of C.products) {
  const c = C.categories.find((x) => x.id === p.cat);
  page(`product/${p.id}/index.html`, "product", {
    title: `${p.name.includes(p.model) ? p.name : `${p.name} (${p.model})`} | ${site}`,
    description: p.summary,
    keywords: [p.name, p.model, ...(p.variants || []), ...c.keywords.split(", ")],
    image: p.image,
    ld: breadcrumb([["Home", ""], [c.name, `products/${c.id}/`], [p.name, `product/${p.id}/`]]),
    attrs: { id: p.id }
  });
}

const brandNames = C.spares.map((b) => b.name).join(", ");
page("spare-parts/index.html", "spare-parts", {
  title: `Spare Parts | ${site}`,
  description: `Nozzles, feeders and spare parts for ${brandNames} SMT machines.`
});
for (const b of C.spares) {
  page(`spare-parts/${b.id}/index.html`, "spare-parts", { title: `${b.name} Spare Parts | ${site}`, description: b.note, attrs: { brand: b.id } });
}

page("about/index.html", "about", {
  title: `About Us | ${site}`,
  description: `${site}, Bangalore — ${S.tagline}. SMT equipment, spare parts and consumables with consulting, installation and after-sales support.`
});
page("contact/index.html", "contact", {
  title: `Contact & Enquiry | ${site}`,
  description: `Contact ${site} in Bangalore for SMT machines, nozzles, feeders, spare parts and consumables. Call ${S.phone} or send an enquiry.`
});
page("404.html", "404", { title: `Page not found | ${site}`, description: "The page you are looking for could not be found." });

fs.writeFileSync(path.join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join("\n")}
</urlset>
`);
fs.writeFileSync(path.join(root, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${abs("sitemap.xml")}\n`);

console.log(`Built ${count} pages.`);
