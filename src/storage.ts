import { get, set } from "idb-keyval";
import { createClient } from "@supabase/supabase-js";
import type { Data, Profile, Sample } from "./engine";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_KEY;
export const db =
  url && key?.startsWith("sb_publishable_") ? createClient(url, key) : null;
export const careers: Record<string, string[]> = {
  Artifice: ["treasure-hunting", "archaeology"],
  Synthweaving: ["underworld-trading", "archaeology"],
  Armormech: ["underworld-trading", "scavenging"],
  Armstech: ["investigation", "scavenging"],
  Cybertech: ["underworld-trading", "scavenging"],
  Biochem: ["diplomacy", "bioanalysis"],
};
export const servers = [
  "Darth Malgus",
  "Satele Shan",
  "Shae Vizla",
  "Star Forge",
  "The Leviathan",
  "Tulak Hord",
];
export const fresh = (): Profile => ({
  id: crypto.randomUUID(),
  name: "Новый персонаж",
  server: servers[0],
  craft: "Artifice",
  mission: "treasure-hunting",
  gather: "archaeology",
  levels: [700, 700, 700],
  crew: [50, 40, 30, 20],
  budget: 500000,
  advanced: false,
  estimates: false,
  blocked: [],
});
export function valid(p: Profile) {
  return (
    p &&
    typeof p.name === "string" &&
    p.name.trim() &&
    p.name.length <= 60 &&
    servers.includes(p.server) &&
    Object.hasOwn(careers, p.craft) &&
    Object.values(careers).some((x) => x[0] === p.mission) &&
    [...Object.values(careers).map((x) => x[1]), "slicing"].includes(
      p.gather,
    ) &&
    Array.isArray(p.levels) &&
    p.levels.length === 3 &&
    p.levels.every((x) => Number.isInteger(x) && x >= 0 && x <= 700) &&
    Array.isArray(p.crew) &&
    p.crew.length > 0 &&
    p.crew.every((x) => Number.isInteger(x) && x >= 1 && x <= 50) &&
    Number.isSafeInteger(p.budget) &&
    p.budget >= 0 &&
    Array.isArray(p.blocked) &&
    p.blocked.every((x) => typeof x === "string") &&
    typeof p.advanced === "boolean" &&
    typeof p.estimates === "boolean"
  );
}
async function load(path: string, check: (x: any) => boolean) {
  try {
    const res = await fetch(path, {
      signal: AbortSignal.timeout(18000),
      cache: "no-cache",
    });
    const d = await res.json();
    if (!res.ok || !check(d)) throw Error();
    await set(path, d).catch(() => {});
    return { d, offline: false };
  } catch {
    const d = await get(path);
    if (!d || !check(d))
      throw Error("Нет данных. Проверьте сеть и обновите GTN.");
    return { d, offline: true };
  }
}
export async function fetchData(p: Profile) {
  const base = "https://swtorfiles.jedipedia.net/";
  const [c, g] = await Promise.all([
    load("./data/catalog.json", (x) => !!x.patch && !!x.rewards),
    load(
      base +
        "observed/gtn/" +
        p.server.toLowerCase().replaceAll(" ", "-") +
        ".json",
      (x) => x.shard === p.server && x.schema === 1 && x.listings.length > 0,
    ),
  ]);
  const patch = c.d.patch;
  const [a, b, e] = await Promise.all(
    [p.craft.toLowerCase(), p.mission, p.gather].map((s) =>
      load(
        base + "data/crafting/" + patch + "/en/" + s + ".json",
        (x) => x.skill === s && x.patch === patch && x.schema === 1,
      ),
    ),
  );
  const data: Data = {
    names: c.d.names,
    rewards: c.d.rewards,
    market: g.d.listings,
    recipes: a.d.recipes,
    missions: [b.d.missions, e.d.missions],
  };
  return {
    patch,
    data,
    asOf: g.d.asOf,
    offline: [a, b, e, c, g].some((x) => x.offline),
  };
}
export type Log = {
  id: string;
  patch: string;
  mission: string;
  outcome: string;
  drops: Record<string, number>;
  influence: number;
  level: number;
};
export function localStats(logs: Log[]): Sample[] {
  const by = new Map<string, Log[]>();
  for (const l of logs) by.set(l.mission, [...(by.get(l.mission) || []), l]);
  return Array.from(by).flatMap(([mission, ls]) =>
    Array.from(new Set(ls.flatMap((l) => Object.keys(l.drops)))).map(
      (item) => ({
        mission,
        item,
        n: ls.length,
        mean: ls.reduce((a, l) => a + (l.drops[item] || 0), 0) / ls.length,
      }),
    ),
  );
}
