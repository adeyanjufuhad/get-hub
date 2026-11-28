// Generates favicons and install (PWA) icons for the student site and the admin console
// from the GET wordmark in public/logo-get.svg.
//
//   node scripts/generate-icons.mjs
//
// Student site: tangerine tile, cream wordmark. Admin console: ink tile, cream wordmark
// and a tangerine "live" dot, so the two are easy to tell apart on a home screen.
// Outputs are committed; rerun only when the logo or colours change.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(here, "..");
const adminDir = path.resolve(frontendDir, "..", "admin");

const logoSvg = await readFile(path.join(frontendDir, "public", "logo-get.svg"), "utf8");
const logoPath = logoSvg.match(/<path d="([^"]+)"/)[1];
const LOGO_W = 845.3;
const LOGO_H = 418.7;

const CREAM = "#FFF7ED";
const TANGERINE = "#EA580C";
const INK = "#141413";

/**
 * @param {{ bg: string, fg: string, logoWidth: number, radius: number, dot?: string, dotAt?: [number, number, number], offsetY?: number }} o
 */
function tile({ bg, fg, logoWidth, radius, dot, dotAt = [398, 114, 46], offsetY = 0 }) {
  const s = logoWidth / LOGO_W;
  const h = LOGO_H * s;
  const x = (512 - logoWidth) / 2;
  const y = (512 - h) / 2 + offsetY;
  const dotMark = dot
    ? `<circle cx="${dotAt[0]}" cy="${dotAt[1]}" r="${dotAt[2]}" fill="${dot}"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
    `<rect width="512" height="512" rx="${radius}" fill="${bg}"/>` +
    `<path transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(5)})" fill="${fg}" d="${logoPath}"/>` +
    dotMark +
    `</svg>`;
}

const apps = [
  {
    name: "student site",
    dir: frontendDir,
    any: tile({ bg: TANGERINE, fg: CREAM, logoWidth: 340, radius: 112 }),
    // Maskable icons are cropped to a circle-ish safe zone, so no corner radius and a smaller mark.
    maskable: tile({ bg: TANGERINE, fg: CREAM, logoWidth: 280, radius: 0 }),
    apple: tile({ bg: TANGERINE, fg: CREAM, logoWidth: 320, radius: 0 }),
  },
  {
    name: "admin console",
    dir: adminDir,
    any: tile({ bg: INK, fg: CREAM, logoWidth: 330, radius: 112, dot: TANGERINE, offsetY: 18 }),
    // The dot moves inward so it stays inside the maskable safe zone.
    maskable: tile({ bg: INK, fg: CREAM, logoWidth: 270, radius: 0, offsetY: 14, dot: TANGERINE, dotAt: [366, 158, 30] }),
    apple: tile({ bg: INK, fg: CREAM, logoWidth: 310, radius: 0, dot: TANGERINE, offsetY: 18 }),
  },
];

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** An .ico that wraps PNG images (supported by every current browser). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

for (const app of apps) {
  const appDir = path.join(app.dir, "app");
  const iconsDir = path.join(app.dir, "public", "icons");
  await mkdir(appDir, { recursive: true });
  await mkdir(iconsDir, { recursive: true });

  // Next.js App Router picks these up and adds the <link> tags itself.
  await writeFile(path.join(appDir, "icon.svg"), app.any);
  await writeFile(path.join(appDir, "apple-icon.png"), await png(app.apple, 180));
  await writeFile(
    path.join(appDir, "favicon.ico"),
    ico([
      { size: 16, data: await png(app.any, 16) },
      { size: 32, data: await png(app.any, 32) },
      { size: 48, data: await png(app.any, 48) },
    ])
  );

  // Web app manifest icons.
  for (const size of [192, 512]) {
    await writeFile(path.join(iconsDir, `icon-${size}.png`), await png(app.any, size));
    await writeFile(path.join(iconsDir, `maskable-${size}.png`), await png(app.maskable, size));
  }
  await writeFile(path.join(iconsDir, "icon.svg"), app.any);
  console.log(`icons written for the ${app.name} (${path.relative(process.cwd(), app.dir) || "."})`);
}
