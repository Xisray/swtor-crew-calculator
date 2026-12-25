import test from "node:test";
import assert from "node:assert/strict";
import { duration, net, solve } from "../src/engine.ts";
import { gradeDrops } from "../src/grade.ts";
test("time and marginal fees", () => {
  assert.equal(duration(3220000, 50), 805);
  assert.equal(duration(6430000, 50), 1607);
  for (const [p, n] of [
    [106, 100],
    [1060000, 1000000],
    [10780000, 10000000],
    [109780000, 100000000],
    [3447780000, 3000000000],
  ])
    assert.equal(net(p), n);
});
test("grade 11 is material specific", () => {
  assert.equal(
    gradeDrops("Rich Yield: Grade 11 Scavenged Metals", 5)[0].name,
    "Premium Duranium Plating",
  );
  assert.equal(gradeDrops("Grade 11 Lockboxes", 2).length, 0);
});
const profile = {
  levels: [700, 700, 700],
  crew: [20, 50],
  budget: 1000,
  blocked: [],
};
const m = {
  id: "a",
  name: "A",
  timeMs: 100000,
  skillLevel: 1,
  ranks: { grey: 40 },
  cost: 500,
};
const drop = { normal: [{ id: "ore", amount: "2", percent: "100%" }] };
const data = {
  recipes: [],
  names: { ore: "Ore" },
  missions: [[m], []],
  rewards: { a: drop, b: drop },
  market: [
    { item: "ore", price: 1060, median7d: 1060, sold7d: 1000, quantity: 10 },
  ],
};
test("mission exclusive, crew priority, budget, blacklist and skill", () => {
  const fast = (p) => solve({ ...profile, ...p }, data)[0].rows;
  assert.deepEqual(
    fast({}).map((x) => x.inf),
    [50],
  );
  assert.equal(fast({ budget: 499 }).length, 0);
  assert.equal(fast({ blocked: ["a"] }).length, 0);
  assert.equal(fast({ levels: [700, 0, 0] }).length, 0);
  assert.equal(
    solve(profile, { ...data, missions: [[m, { ...m, id: "b" }], []] })[0].rows
      .length,
    2,
  );
});
test("craft consumes stock and can repeat, no phantom items", () => {
  const craft = {
    id: "c",
    name: "Crystal",
    timeMs: 60000,
    skillLevel: 1,
    itemId: "x",
    materials: [{ id: "ore", quantity: 1 }],
    quantity: 1,
    sources: [{ type: "trainer" }],
  };
  const d = {
    ...data,
    missions: [],
    recipes: [craft],
    market: [
      ...data.market,
      { ...data.market[0], item: "x", price: 9000, median7d: 9000 },
    ],
  };
  const run = () => solve({ ...profile, budget: 3000 }, d)[0].rows.length;
  assert.equal(run(), 2);
  d.market[0] = { ...d.market[0], quantity: 1 };
  assert.equal(run(), 1);
});
