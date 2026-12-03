import fs from "fs";
import path from "path";
import crypto from "crypto";

const html = fs.readFileSync(
  "html-template/Home Page with all tabs/Home-Cars.html",
  "utf8",
);
const start = html.indexOf("Popular Tours");
const end = html.indexOf("Featured Flights", start);
const chunk = html.slice(start, end);

const cards = [...chunk.matchAll(/<a class="fc fc-poster"[\s\S]*?<\/a>/g)].map((m) => m[0]);

const isCarOrTransfer = (title) =>
  /transfer|shuttle|rental|airport.*hotel|hotel.*airport|by car|luxury van|speedboat/i.test(
    title,
  );

const outDir = "public/featured/cars";
fs.mkdirSync(outDir, { recursive: true });

const items = [];
for (const card of cards) {
  const titleMatch = card.match(/<h3 class=fc-title[^>]*>([^<]+)<\/h3>/);
  if (!titleMatch) continue;
  const title = titleMatch[1].replace(/&amp;/g, "&").trim();
  if (!isCarOrTransfer(title)) continue;

  const location = card.match(/x-text=t\.location>([^<]*)</)?.[1] || "";
  const price = parseFloat(card.match(/money\(t\.price\)>([^<]+)/)?.[1] || "0");
  const rating = parseFloat(card.match(/toFixed\(1\)>([^<]+)/)?.[1] || "4.8");
  const discRaw = card.match(/words\.off>(-?\d+)%/)?.[1];
  const discount = discRaw ? Math.abs(parseInt(discRaw, 10)) : undefined;
  const daysText = card.match(/daysText\(t\)>([^<]+)/)?.[1] || "1 Day";
  const href = card.match(/href=(https:\/\/[^\s>/]+\/tour\/[^\s>]+)/)?.[1] || "";
  const id = href.match(/\/(\d+)\//)?.[1] || String(items.length + 1);

  const imgMatch = card.match(
    /<img[^>]+src=(?:"(data:image\/[^"]+)"|'(data:image\/[^']+)'|(data:image\/[^\s>]+))/,
  );
  const dataUri = imgMatch?.[1] || imgMatch?.[2] || imgMatch?.[3];
  let image = "/featured/tours/tours-051-b44ea6543e.jpg";
  if (dataUri?.startsWith("data:image")) {
    const m = dataUri.match(/^data:image\/([\w+]+);base64,(.+)$/);
    if (m) {
      const ext = m[1] === "jpeg" ? "jpg" : m[1].replace("+xml", "");
      const hash = crypto.createHash("md5").update(m[2].slice(0, 200)).digest("hex").slice(0, 10);
      const file = `cars-${id}-${hash}.${ext}`;
      const dest = path.join(outDir, file);
      if (!fs.existsSync(dest)) {
        fs.writeFileSync(dest, Buffer.from(m[2], "base64"));
      }
      image = `/featured/cars/${file}`;
    }
  }

  let days = 1;
  let nights = 0;
  const dm = daysText.match(/(\d+)\s*Day/i);
  const nm = daysText.match(/(\d+)\s*Night/i);
  if (dm) days = parseInt(dm[1], 10);
  if (nm) nights = parseInt(nm[1], 10);

  items.push({
    id,
    title,
    location,
    image,
    days,
    nights,
    price,
    currency: "USD",
    discount,
    rating: Number.isFinite(rating) ? rating : 4.8,
    type: /rental|bike/i.test(title) ? "rental" : "transfer",
  });
}

// Prefer geographic diversity: one per city, then fill
const byCity = new Map();
for (const it of items) {
  if (!byCity.has(it.location)) byCity.set(it.location, []);
  byCity.get(it.location).push(it);
}

const unique = [];
const seenTitle = new Set();
// Round-robin cities
const cities = [...byCity.keys()];
let round = 0;
while (unique.length < 8 && round < 5) {
  for (const city of cities) {
    const list = byCity.get(city);
    const candidate = list[round];
    if (!candidate) continue;
    const key = candidate.title.toLowerCase();
    if (seenTitle.has(key)) continue;
    seenTitle.add(key);
    unique.push(candidate);
    if (unique.length >= 8) break;
  }
  round++;
}

fs.writeFileSync("src/data/mock/featuredCars.ts", `export type FeaturedCar = {
  id: string;
  title: string;
  location: string;
  image: string;
  days: number;
  nights: number;
  price: number;
  currency: string;
  discount?: number;
  rating: number;
  type: "transfer" | "rental";
};

export const featuredCars: FeaturedCar[] = ${JSON.stringify(unique, null, 2)};
`);

console.log("wrote featuredCars.ts", unique.length);
unique.forEach((u) => console.log("-", u.location, u.type, u.title.slice(0, 60)));
