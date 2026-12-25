import { materials, gradeDrops } from "./grade.ts";
export type Profile = {
  id: string;
  name: string;
  server: string;
  craft: string;
  mission: string;
  gather: string;
  levels: number[];
  crew: number[];
  budget: number;
  estimates: boolean;
  advanced: boolean;
  blocked: string[];
};
type Material = { id: string; name: string; quantity: number };
export function combine(items: Material[]) {
  const amounts = new Map<string, Material>();
  for (const x of items) {
    const prev = amounts.get(x.id);
    if (prev) prev.quantity += x.quantity;
    else amounts.set(x.id, { ...x });
  }
  return [...amounts.values()];
}
export function gradeAt(missions: Mission[], level: number) {
  return Math.max(
    0,
    ...missions
      .filter((m) => !m.deprecated && !m.unlockable && m.skillLevel <= level)
      .map((m) => m.grade || 0),
  );
}
type Mission = {
  id: string;
  name: string;
  timeMs: number;
  skillLevel: number;
  deprecated: boolean;
  grade: number;
  unlockable: boolean;
  cost: number;
  ranks: { yellow: number; green: number; grey: number };
  tier: number;
  rewardText: string;
};
type Recipe = {
  id: string;
  itemId: string;
  name: string;
  skillLevel: number;
  timeMs: number;
  deprecated: boolean;
  quantity: number;
  materials: Material[];
  sources: { type: string }[];
};
type Market = {
  item: string;
  quantity: number;
  price: number;
  median7d: number;
  sold7d: number;
};
type Drop = { id: string; amount: string; percent: string };
export type Data = {
  market: Market[];
  missions: Mission[][];
  recipes: Recipe[];
  names: Record<string, string>;
  rewards: Record<string, { normal?: Drop[]; exceptional?: Drop[] }>;
};
export type Sample = { mission: string; item: string; mean: number; n: number };
export type Row = {
  index: number;
  inf: number;
  id: string;
  name: string;
  skill: string;
  seconds: number;
  cost: number;
  gain: number;
  buy: Material[];
  sell: Material[];
  source: string;
  steps: string[];
  craft: boolean;
};
export function net(price: number) {
  for (const [base, tax, rate] of [
    [1e9, 127780000, 0.16],
    [5e8, 57780000, 0.14],
    [1e8, 9780000, 0.12],
    [1e7, 780000, 0.1],
    [1e6, 60000, 0.08],
    [0, 0, 0.06],
  ]) {
    if (price >= base + tax) return base + (price - base - tax) / (1 + rate);
  }
  return 0;
}
export const duration = (ms: number, inf: number) =>
  Math.max(1, Math.floor((ms * (200 - 3 * inf)) / 200000));
export const rank = (m: Mission, l: number) =>
  l >= m.ranks.grey ? 0 : l >= m.ranks.green ? 1 : l >= m.ranks.yellow ? 2 : 3;
export function solve(p: Profile, d: Data, samples: Sample[] = []) {
  const market = new Map(d.market.map((x) => [x.item, x]));
  const names = { ...d.names, ...materials };
  const recipes = d.recipes.filter(
    (r) =>
      !r.deprecated &&
      r.skillLevel <= p.levels[0] &&
      r.timeMs &&
      r.materials.length &&
      !p.blocked.includes(r.id) &&
      (p.advanced ||
        r.sources.some((s) => ["starter", "trainer"].includes(s.type))),
  );
  const byItem = new Map(recipes.map((r) => [r.itemId, r]));
  const variants: {
    r: Recipe;
    buy: Material[];
    steps: string[];
    ms: number;
  }[] = [];
  for (const r of recipes) {
    names[r.itemId] = r.name;
    if (!market.get(r.itemId)?.sold7d) continue;
    let ways = [
      { r, buy: [] as Material[], steps: [] as string[], ms: r.timeMs },
    ];
    for (const mat of r.materials) {
      const sub = byItem.get(mat.id);
      const count = sub ? Math.ceil(mat.quantity / sub.quantity) : 0;
      ways = ways
        .flatMap((w) => [
          ...(market.get(mat.id)?.price
            ? [{ ...w, buy: [...w.buy, mat] }]
            : []),
          ...(sub && count > 0
            ? [
                {
                  r,
                  buy: [
                    ...w.buy,
                    ...sub.materials.map((a) => ({
                      ...a,
                      quantity: a.quantity * count,
                    })),
                  ],
                  steps: [...w.steps, sub.name + " × " + count],
                  ms: w.ms + sub.timeMs * count,
                },
              ]
            : []),
        ])
        .slice(0, 64);
    }
    variants.push(...ways);
  }
  const candidates = p.crew.map((inf, index) => {
    const rows: Row[] = [];
    function add(row: Omit<Row, "gain" | "inf" | "index">) {
      let income = 0;
      for (const x of row.sell) {
        const t = market.get(x.id);
        if (!t?.sold7d || !t.median7d) continue;
        const gross =
          net(Math.min(t.price || Infinity, t.median7d)) * x.quantity;
        income += gross - Math.max(100, Math.min(10000, gross * 0.0001));
      }
      const gain = income - row.cost;
      if (gain > 0 && row.seconds > 0 && row.cost <= p.budget)
        rows.push({ ...row, inf, index, gain });
    }
    for (const { r, buy, steps, ms } of variants) {
      const cost = buy.reduce(
        (n, x) => n + (market.get(x.id)?.price || Infinity) * x.quantity,
        0,
      );
      add({
        id: r.id,
        name: r.name,
        skill: p.craft,
        craft: true,
        cost,
        buy,
        steps,
        seconds: duration(ms, inf),
        sell: [{ id: r.itemId, name: r.name, quantity: r.quantity }],
        source: "Рецепт · без крита",
      });
    }
    d.missions.forEach((list, k) =>
      list.forEach((m) => {
        const l = p.levels[k + 1];
        if (
          m.deprecated ||
          m.unlockable ||
          m.skillLevel > l ||
          !m.timeMs ||
          p.blocked.includes(m.id)
        )
          return;
        const obs = samples.filter((x) => x.mission === m.id);
        const reward = d.rewards[m.id];
        let source = "Jedipedia · оценка",
          sell: Material[] = [];
        if (obs.length) {
          source = "Журнал · " + obs[0].n;
          sell = obs.map((o) => ({
            id: o.item,
            name: names[o.item] || o.item,
            quantity: o.mean,
          }));
        } else if (reward?.normal) {
          const i = rank(m, l),
            pass = 1 - [0.01, 0.06, 0.1, 0.15][i],
            crit = [0.15, 0.11, 0.08, 0.05][i] + inf * 0.001;
          const qty = new Map<string, number>();
          for (const [drops, weight] of [
            [reward.normal, 1 - crit],
            [reward.exceptional ?? reward.normal, crit],
          ] as const) {
            for (const a of drops) {
              const v = a.amount.split(/[–-]/).map(Number);
              const amount =
                ((((v[0] + v.at(-1)!) / 2) * parseFloat(a.percent)) / 100) *
                weight *
                pass;
              if (amount > 0) qty.set(a.id, (qty.get(a.id) || 0) + amount);
            }
          }
          sell = Array.from(qty, ([id, quantity]) => ({
            id,
            name: names[id] || id,
            quantity,
          }));
        } else if (p.estimates && m.grade === 11) {
          source = "Гипотеза Grade 11";
          sell = gradeDrops(m.rewardText, m.tier).map((x) => ({
            ...x,
            quantity: x.quantity * (1 - [0.01, 0.06, 0.1, 0.15][rank(m, l)]),
          }));
        } else if (
          p.estimates &&
          m.grade < 11 &&
          /^(Moderate|Abundant|Bountiful|Rich) Yield/.test(m.rewardText)
        ) {
          // Never guess a material id.
          const known = list.find(
            (a) =>
              !a.deprecated &&
              a.grade === m.grade &&
              a.rewardText.split(":")[1]?.trim() ===
                m.rewardText.split(":")[1]?.trim() &&
              d.rewards[a.id]?.normal?.length === 1,
          );
          if (!known) return;
          const id = d.rewards[known.id].normal![0].id;
          source = "Гипотеза по Grade";
          sell = [
            {
              id,
              name: names[id] || id,
              quantity:
                (m.tier - 1) *
                (k === 1 && p.gather !== "slicing" ? 2 : 1.5) *
                (1 - [0.01, 0.06, 0.1, 0.15][rank(m, l)]),
            },
          ];
        }
        if (sell.length)
          add({
            id: m.id,
            name: m.name,
            skill: k ? p.gather : p.mission,
            seconds: duration(m.timeMs, inf),
            source,
            cost: m.cost,
            buy: [],
            sell,
            craft: false,
            steps: [],
          });
      }),
    );
    return rows;
  });
  return [
    "Быстрый старт",
    "Долгий вылет",
    "Максимум за запуск",
    "Только добыча",
  ].map((title, mode) => {
    const selected: Row[] = [],
      used = new Set<string>(),
      stock = new Map<string, number>(),
      sales = new Map<string, number>();
    let spent = 0;
    const score = (r: Row) =>
      mode === 0
        ? r.gain / r.seconds
        : mode === 1
          ? r.gain * Math.sqrt(r.seconds)
          : r.gain;
    const all = candidates
      .flat()
      .filter((r) =>
        mode === 0
          ? r.seconds <= 900
          : mode === 1
            ? r.seconds >= 900
            : mode !== 3 || !r.craft,
      );
    all.sort((a, b) => score(b) - score(a) || b.inf - a.inf);
    const busy = new Set<number>();
    for (const r of all) {
      if (busy.has(r.index) || used.has(r.id) || spent + r.cost > p.budget)
        continue;
      const next = new Map(stock);
      for (const x of r.buy) next.set(x.id, (next.get(x.id) || 0) + x.quantity);
      if ([...next].some(([id, q]) => q > (market.get(id)?.quantity || 0)))
        continue;
      if (
        r.sell.some(
          (x) =>
            x.quantity + (sales.get(x.id) || 0) >
            Math.max(x.quantity, (market.get(x.id)?.sold7d || 0) / 7),
        )
      )
        continue;
      for (const [id, q] of next) stock.set(id, q);
      for (const x of r.sell)
        sales.set(x.id, (sales.get(x.id) || 0) + x.quantity);
      selected.push(r);
      spent += r.cost;
      busy.add(r.index);
      if (!r.craft) used.add(r.id);
      if (busy.size === p.crew.length) break;
    }
    return {
      title,
      spent,
      shopping: combine(selected.flatMap((r) => r.buy)).map((x) => ({
        ...x,
        price: market.get(x.id)!.price,
      })),
      listings: combine(selected.flatMap((r) => r.sell)).map((x) => {
        const m = market.get(x.id);
        const price =
          m?.sold7d && m.median7d ? Math.min(m.price, m.median7d) : 0;
        return { ...x, price };
      }),
      rows: selected.sort((a, b) => b.inf - a.inf),
      gain: selected.reduce((a, r) => a + r.gain, 0),
      seconds: Math.max(0, ...selected.map((r) => r.seconds)),
    };
  });
}
