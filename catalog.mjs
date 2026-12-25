// Cache compact mission observations at build time. GTN stays client-side.
import { mkdir, writeFile } from "node:fs/promises";
const root = "https://swtor.jedipedia.net/";
async function read(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.text();
    } catch {}
  }
  throw Error(url);
}
const html = await read(root + "en/crew-skills");
const versions = JSON.parse(html.match(/"craftingPatches":(\[[^\]]+\])/)[1]);
const patch = versions.at(-1);
if (!/^[\da-z.]+$/.test(patch)) throw Error("Bad patch");
const rewards = {},
  names = {};
for (const skill of "treasure-hunting investigation diplomacy underworld-trading archaeology bioanalysis scavenging slicing".split(
  " ",
)) {
  const d = JSON.parse(
    await read(
      root +
        "ajax/getCraftingMissionRewards.php?patch=" +
        patch +
        "&lang=en&skill=" +
        skill,
    ),
  );
  if (d.patch !== patch || d.schema !== 2 || d.skill !== skill)
    throw Error(skill);
  for (const [id, item] of Object.entries(d.items)) names[id] = item.name;
  Object.assign(rewards, d.missions);
}
await mkdir("public/data", { recursive: true });
await writeFile(
  "public/data/catalog.json",
  JSON.stringify({ patch, rewards, names }),
);
console.log(patch, Object.keys(rewards).length, "observations");
