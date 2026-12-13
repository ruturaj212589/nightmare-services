import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const source = process.argv[2] || path.resolve("../Nightmare-Game-Covers");
const root = path.resolve("public/art/game-covers");
const pairs = {
  "007-first-light": "007-first-light",
  "ark-survival-ascended": "ark-survival-ascended-online",
  "black-myth-wukong": "black-myth-wukong",
  "bodycam": "bodycam-online",
  "borderlands-4": "borderlands-4-online",
  "call-of-duty-black-ops": "call-of-duty-black-ops-online",
  "cities-skylines-2": "cities-skylines-ii",
  "clair-obscur-expedition-33": "clair-obscur-expedition-33",
  "crime-scene-cleaner": "crime-scene-cleaner",
  "crime-simulator": "crime-simulator",
  "cyberpunk-2077": "cyberpunk-2077",
  "dark-souls-3": "dark-souls-iii",
  "death-stranding-2-deluxe": "death-stranding-2-on-the-beach-deluxe",
  "death-stranding-2": "death-stranding-2-the-beach",
  "ea-sports-fc-27": "ea-sports-fc-27",
  "elden-ring": "elden-ring-online",
  "for-the-king-2": "for-the-king-2-online",
  "forza-horizon-5": "forza-horizon-5-online",
  "forza-horizon-6": "forza-horizon-6",
  "ghost-of-tsushima": "ghost-of-tsushima-directors-cut",
  "god-of-war-2018": "god-of-war-2018",
  "god-of-war-ragnarok": "god-of-war-ragnarok",
  "khazan-first-berserker": "khazan-the-first-berserker",
  "kingdom-come-deliverance-2": "kingdom-come-deliverance-ii",
  "left-4-dead-2": "left-4-dead-2-online",
  "lego-batman-legacy": "lego-batman-legacy-of-the-dark-knight",
  "little-nightmares-3": "little-nightmares-3",
  "midnight-shift": "midnight-shift",
  "mortal-kombat-1": "mortal-kombat-1-online",
  "nioh-3": "nioh-3",
  "party-animals": "party-animals-online",
  "pragmata-deluxe": "pragmata-digital-deluxe-edition",
  "pragmata": "pragmata",
  "repo": "repo-online",
  "resident-evil-requiem": "resident-evil-requiem",
  "sekiro": "sekiro-shadows-die-twice",
  "shadow-of-the-tomb-raider": "tomb-raider-shadow-of-the-tomb-raider-definitive-edition",
  "sons-of-the-forest": "sons-of-the-forest-online",
  "spider-man-2": "marvels-spider-man-2",
  "spider-man-miles-morales": "marvels-spider-man-miles-morales",
  "stellar-blade": "stellar-blade",
  "street-fighter-6": "street-fighter-6-online",
  "the-last-of-us-part-2": "the-last-of-us-part-ii",
  "world-war-z": "world-war-z-online",
  "zort": "zort"
};

await mkdir(root, { recursive: true });
const manifest = [];
for (const [file, slug] of Object.entries(pairs)) {
  const input = path.join(source, file + ".jpg");
  const output = path.join(root, slug + ".webp");
  const image = sharp(input).rotate();
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) throw new Error("Invalid image: " + input);
  const info = await image.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85, effort: 5 }).toFile(output);
  manifest.push({
    slug,
    cover: "/art/game-covers/" + slug + ".webp",
    width: info.width,
    height: info.height,
    source: "Nightmare-Game-Covers.zip/" + file + ".jpg",
    permission: "User supplied; commercial usage rights not verified"
  });
}
await writeFile("data/zip-game-artwork.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("Imported " + manifest.length + " game covers.");
