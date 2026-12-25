import { gradeAt } from "./engine";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { get, set } from "idb-keyval";
import {
  careers,
  servers,
  fetchData,
  db,
  fresh,
  valid,
  localStats,
  type Log,
} from "./storage";
import { materials } from "./grade";
import type { Profile, Sample, solve } from "./engine";
import "./style.css";

const fmt = (x: number) => Math.round(x).toLocaleString("ru-RU");
const dur = (s: number) =>
  Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
const label = (s: string) =>
  s
    .split("-")
    .map((t) => t[0].toUpperCase() + t.slice(1))
    .join(" ");
const options = (a: string[]) =>
  [...new Set(a)].map((x) => (
    <option key={x} value={x}>
      {label(x)}
    </option>
  ));
type Loaded = Awaited<ReturnType<typeof fetchData>>;
function App({ initial, history }: { initial: Profile[]; history: Log[] }) {
  const [list, setList] = useState(initial),
    [p, change] = useState(initial[0]),
    [logs, record] = useState(history);
  const [loaded, update] = useState<Loaded>(),
    [refresh, reload] = useState(0),
    [err, error] = useState(""),
    [note, tell] = useState("");
  const [plans, result] = useState<ReturnType<typeof solve>>(),
    [chosen, choose] = useState(-1);
  const [page, show] = useState("Планы"),
    [user, login] = useState(""),
    [shared, stats] = useState<Sample[]>([]);
  const [mid, pick] = useState(""),
    [outcome, status] = useState("normal"),
    [loot, fill] = useState<Record<string, number>>({}),
    [member, assign] = useState(0);
  const edit = (x: Partial<Profile>) => {
    change({ ...p, ...x });
    choose(-1);
    tell("");
  };
  const save = (arr: Profile[]) => {
    setList(arr);
    set("profiles", arr).catch(() => tell("Не удалось сохранить в браузере"));
  };
  function select(a: Profile) {
    change(a);
    choose(-1);
    show("Планы");
    tell("");
    pick("");
    fill({});
    assign(0);
  }
  useEffect(() => {
    if (valid(p)) save([p, ...list.filter((a) => a.id !== p.id)]);
  }, [p]);
  useEffect(() => {
    let active = true;
    update(undefined);
    error("");
    stats([]);
    pick("");
    fill({});
    choose(-1);
    fetchData(p)
      .then((v) => {
        if (!active) return;
        update(v);
        db?.rpc("crew_stats", { version: v.patch }).then(({ data, error }) => {
          if (active && data) stats(data);
          if (active && error) tell(error.message);
        });
      })
      .catch((e) => {
        if (active) error(e.message);
      });
    return () => {
      active = false;
    };
  }, [p.server, p.craft, p.gather, p.mission, refresh]);
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((_, s) =>
      login(s?.user.email || ""),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    result(undefined);
    choose(-1);
    if (!loaded || !valid(p)) return;
    const w = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    const personal = localStats(logs.filter((l) => l.patch === loaded.patch));
    const samples = [
      ...personal,
      ...shared.filter((x) => !personal.some((y) => y.mission === x.mission)),
    ];
    w.onmessage = (e) => (e.data ? result(e.data) : error("Ошибка расчёта"));
    w.onerror = () => error("Ошибка расчёта");
    const id = setTimeout(
      () => w.postMessage({ profile: p, data: loaded.data, samples }),
      160,
    );
    return () => {
      clearTimeout(id);
      w.terminate();
    };
  }, [loaded, p, logs, shared]);
  const plan = plans?.[chosen],
    names = {
      ...loaded?.data.names,
      ...materials,
      "16141173778761170914": "Legendary Ember",
    };
  const missions =
    loaded?.data.missions.flatMap((a, k) =>
      a
        .filter((m) => !m.deprecated && m.skillLevel <= p.levels[k + 1])
        .map((m) => ({ ...m, k })),
    ) || [];
  const mission = missions.find((x) => x.id === mid) || missions[0];
  function exportOne() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
    );
    a.download = "crew-" + p.name + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function upload(f?: File) {
    if (!f) return;
    try {
      const a = JSON.parse(await f.text());
      if (!valid(a)) throw Error();
      select({ ...a, id: crypto.randomUUID() });
    } catch {
      tell("Проверьте JSON персонажа");
    }
  }
  async function addLog(send: boolean) {
    if (!mission || !loaded) return;
    const drops =
      outcome === "fail"
        ? {}
        : Object.fromEntries(Object.entries(loot).filter(([, n]) => n > 0));
    if (outcome !== "fail" && !Object.keys(drops).length)
      return tell("Добавьте материалы и количество");
    const log = {
      id: crypto.randomUUID(),
      mission: mission.id,
      influence: p.crew[member] || p.crew[0],
      level: p.levels[mission.k + 1],
      patch: loaded.patch,
      outcome,
      drops,
    };
    if (send) {
      if (!db || !user) return;
      const { error } = await db.from("flights").insert(log);
      if (error) return tell(error.message);
    }
    const next = [log, ...logs];
    await set("logs", next);
    record(next);
    fill({});
    tell(
      send ? "Результат опубликован и сохранён" : "Сохранено в этом браузере",
    );
  }
  async function sync(push: boolean) {
    if (!db || !user) return;
    if (push) {
      const { error } = await db
        .from("pilots")
        .upsert({ id: p.id, profile: p });
      tell(error?.message || "Профиль сохранён в облаке");
    } else {
      const { data, error } = await db.from("pilots").select("profile");
      const a: Profile[] = data?.map((x) => x.profile).filter(valid) || [];
      if (!a.length) return tell(error?.message || "Сохранённых профилей нет");
      const merged = [
        ...a,
        ...list.filter((x) => !a.some((y) => y.id === x.id)),
      ];
      save(merged);
      select(merged[0]);
      tell("Загружено профилей: " + a.length);
    }
  }
  return (
    <>
      <header>
        <div className="logo">
          <svg
            width="38"
            height="38"
            viewBox="0 0 42 42"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="21" cy="21" r="13" />
            <ellipse
              cx="21"
              cy="21"
              rx="22"
              ry="6"
              transform="rotate(-35 21 21)"
            />
            <circle cx="34" cy="11" r="3" fill="currentColor" />
          </svg>
          ОРБИТА <small>SWTOR</small>
        </div>
        <nav>
          {["Планы", "Журнал", "Профиль"].map((x) => (
            <button
              key={x}
              className={x === page ? "active" : ""}
              onClick={() => {
                show(x);
                tell("");
              }}
            >
              {x}
            </button>
          ))}
        </nav>
      </header>
      <main>
        <aside>
          <div className="line">
            <b>Персонаж</b>
            <button title="Добавить персонажа" onClick={() => select(fresh())}>
              ＋ Новый
            </button>
          </div>
          <select
            aria-label="Персонаж"
            value={p.id}
            onChange={(e) => select(list.find((x) => x.id === e.target.value)!)}
          >
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.server}
              </option>
            ))}
          </select>
          <label>
            Сервер
            <select
              value={p.server}
              onChange={(e) => edit({ server: e.target.value })}
            >
              {options(servers)}
            </select>
          </label>
          <label>
            Имя
            <input
              maxLength={60}
              value={p.name}
              onChange={(e) => edit({ name: e.target.value })}
            />
          </label>
          <div className="line">
            <button onClick={exportOne}>↓ JSON</button>
            <label className="link">
              ↑ Импорт
              <input
                hidden
                type="file"
                accept=".json"
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              onClick={() => {
                if (confirm("Удалить персонажа из браузера?")) {
                  const rest = list.filter((x) => x.id !== p.id);
                  save(rest);
                  select(rest[0] || fresh());
                }
              }}
            >
              Удалить
            </button>
          </div>
          <hr />
          <div className="line">
            <b>Профессии</b>
            <small>Навык</small>
          </div>
          {[p.craft, p.mission, p.gather].map((s, i) => (
            <div className="pair" key={i}>
              <select
                aria-label={["Crafting", "Missions", "Gathering"][i]}
                value={s}
                onChange={(e) => {
                  const x = e.target.value;
                  edit(
                    i === 0
                      ? {
                          craft: x,
                          mission: careers[x][0],
                          gather: careers[x][1],
                        }
                      : i === 1
                        ? { mission: x }
                        : { gather: x },
                  );
                }}
              >
                {options(
                  i === 0
                    ? Object.keys(careers)
                    : i === 1
                      ? Object.values(careers).map((x) => x[0])
                      : [...Object.values(careers).map((x) => x[1]), "slicing"],
                )}
              </select>
              <input
                aria-label={"Навык " + s}
                type="number"
                min="0"
                max="700"
                value={p.levels[i]}
                onChange={(e) =>
                  edit({
                    levels: p.levels.map((v, k) =>
                      i === k ? +e.target.value : v,
                    ),
                  })
                }
              />
            </div>
          ))}
          {loaded && (
            <small>
              {loaded.data.missions
                .map(
                  (a, i) =>
                    label(i ? p.gather : p.mission) +
                    " · Grade " +
                    gradeAt(a, p.levels[i + 1]),
                )
                .join(" / ")}
            </small>
          )}
          <hr />
          <div className="line">
            <b>Компаньоны · {p.crew.length}</b>
            <span>
              <button
                disabled={p.crew.length === 1}
                onClick={() => edit({ crew: p.crew.slice(0, -1) })}
              >
                −
              </button>
              <button onClick={() => edit({ crew: [...p.crew, 50] })}>
                ＋
              </button>
            </span>
          </div>
          <small>Влияние каждого · 1–50</small>
          <div className="crew">
            {p.crew.map((x, i) => (
              <label key={i}>
                №{i + 1}
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={x}
                  onChange={(e) =>
                    edit({
                      crew: p.crew.map((v, k) =>
                        i === k ? +e.target.value : v,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
          <label>
            Бюджет, кредиты
            <input
              type="number"
              min="0"
              value={p.budget}
              onChange={(e) => edit({ budget: +e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={p.estimates}
              onChange={(e) => edit({ estimates: e.target.checked })}
            />{" "}
            Включить гипотезы наград, в т. ч. Grade 11
          </label>
          <label>
            <input
              type="checkbox"
              checked={p.advanced}
              onChange={(e) => edit({ advanced: e.target.checked })}
            />{" "}
            Все схемы, включая редкие
          </label>
          {!!p.blocked.length && (
            <button onClick={() => edit({ blocked: [] })}>
              Вернуть исключённые ({p.blocked.length})
            </button>
          )}
        </aside>
        <article>
          <div className="line bar">
            <small>
              {loaded
                ? (loaded.offline ? "Кеш · " : "") +
                  "GTN / " +
                  p.server +
                  " · " +
                  new Date(loaded.asOf).toLocaleString("ru-RU") +
                  " · " +
                  loaded.patch
                : err || "Загружаем рынок и профессии…"}
            </small>
            <button onClick={() => reload(refresh + 1)}>↻ Обновить</button>
          </div>
          {note && <p role="status">{note}</p>}
          {!valid(p) && (
            <p>Проверьте имя, бюджет, навыки (0–700) и влияние (1–50).</p>
          )}
          {page === "Планы" ? (
            <>
              <section className="hero">
                <small>ПЛАНИРОВЩИК ЭКИПАЖА</small>
                <h1>Пути заработка</h1>
                <p>
                  Один параллельный запуск · {p.crew.length} комп. ·{" "}
                  {fmt(p.budget)} кр.
                </p>
              </section>
              <div className="cards">
                {plans?.map((q, i) => (
                  <button
                    key={i}
                    className={"card " + (chosen === i ? "on" : "")}
                    disabled={!q.rows.length}
                    onClick={() => choose(i)}
                  >
                    <small>
                      0{i + 1} /{" "}
                      {
                        ["до 15 мин", "от 15 мин", "без лимита", "без покупок"][
                          i
                        ]
                      }
                    </small>
                    <h3>{q.title}</h3>
                    <strong>
                      {q.rows.length
                        ? "+" + fmt(q.gain) + " кр."
                        : "Нет вариантов"}
                    </strong>
                    <p>
                      {q.rows.length
                        ? dur(q.seconds) + " · затраты " + fmt(q.spent) + " кр."
                        : "Измените настройки"}
                    </p>
                    <small>
                      {q.rows.some((x) => x.source.includes("Гипотеза"))
                        ? "Есть гипотезы · "
                        : ""}
                      {q.rows.length ? q.rows.length + " назнач. ↗" : ""}
                    </small>
                  </button>
                ))}
              </div>
              {!plan ? (
                <p>
                  {plans
                    ? "Выберите путь, чтобы увидеть список покупок и задания."
                    : err || "Подбираем назначения…"}
                </p>
              ) : (
                <>
                  <h2>{plan.title}</h2>
                  {!!plan.shopping.length && (
                    <div className="task">
                      <b>Купить на GTN</b>
                      {plan.shopping.map((a, i) => (
                        <p key={i}>
                          {a.name} × {a.quantity} · {fmt(a.quantity * a.price)}{" "}
                          кр.
                        </p>
                      ))}
                    </div>
                  )}
                  {plan.rows.map((r, i) => (
                    <div className="task" key={r.index}>
                      <div className="line">
                        <small>
                          №{r.index + 1} · Влияние {r.inf}{" "}
                          {i === 0 && r.inf === Math.max(...p.crew)
                            ? "· максимальное"
                            : "· по влиянию №" +
                              (p.crew.filter((v) => v > r.inf).length + 1)}
                        </small>
                        <b>{dur(r.seconds)}</b>
                      </div>
                      <h3>{r.name}</h3>
                      <p>
                        {label(r.skill)} · {r.source} · затраты {fmt(r.cost)}
                      </p>
                      {!!r.steps.length && (
                        <p>Сначала изготовьте {r.steps.join(", ")}</p>
                      )}
                      <p>
                        Ожидается{" "}
                        {r.sell
                          .map(
                            (a) =>
                              a.name + " × " + Number(a.quantity.toFixed(2)),
                          )
                          .join(", ")}
                      </p>
                      <div className="line">
                        <strong>+{fmt(r.gain)} кр.</strong>
                        {!r.craft && (
                          <button
                            onClick={() => {
                              pick(r.id);
                              assign(r.index);
                              fill({});
                              show("Журнал");
                            }}
                          >
                            Внести результат
                          </button>
                        )}
                        <button
                          onClick={() =>
                            edit({ blocked: [...p.blocked, r.id] })
                          }
                        >
                          Исключить
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="task">
                    <b>Продажа на GTN · 12 ч</b>
                    {plan.listings.map((a) => (
                      <p key={a.id}>
                        {a.name} × {Number(a.quantity.toFixed(2))} ·{" "}
                        {a.price ? fmt(a.price) + " кр./шт." : "без оценки"}
                      </p>
                    ))}
                    <small>
                      Выставляйте фактическую добычу. Количество в плане
                      усреднено, цена указана до налога.
                    </small>
                  </div>
                </>
              )}
              <details>
                <summary>Как читать прогноз</summary>
                <p>
                  Оценка при продаже по меньшей из текущей цены и медианы за
                  неделю. Налог прогрессивный, размещение на 12 часов. Сверьте
                  цену партии и доступность схем в игре. Длительность указана в
                  минутах и секундах.
                </p>
                <p>
                  Подбор жадный, без гарантии оптимума. Долгий путь даёт
                  приоритет длительным действиям. Крафт без крита, закупка с
                  возможностью изготовить один уровень компонентов. Для миссий
                  используются диапазоны Jedipedia и её модель критов. Гипотезы
                  Grade 11 приблизительные. Дробные количества — средние.
                  Неизвестные цены не дают выручки.
                </p>
              </details>
            </>
          ) : page === "Журнал" ? (
            <>
              <h1>Журнал миссий</h1>
              <p>
                Локально — {logs.length} записей. Общая статистика —{" "}
                {new Set(shared.map((x) => x.mission)).size} миссий.
              </p>
              {mission && (
                <form
                  className="task"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addLog(false);
                  }}
                >
                  <label>
                    Задание
                    <select
                      value={mission.id}
                      onChange={(e) => {
                        pick(e.target.value);
                        fill({});
                      }}
                    >
                      {missions.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.grade} · {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>{mission.rewardText}</p>
                  <label>
                    Исполнитель
                    <select
                      value={member}
                      onChange={(e) => assign(+e.target.value)}
                    >
                      {p.crew.map((v, i) => (
                        <option value={i} key={i}>
                          №{i + 1} · {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Исход
                    <select
                      value={outcome}
                      onChange={(e) => status(e.target.value)}
                    >
                      <option value="normal">Успех</option>
                      <option value="critical">Крит</option>
                      <option value="fail">Провал</option>
                    </select>
                  </label>
                  {outcome !== "fail" && (
                    <>
                      <label>
                        Добавить материал
                        <select
                          value=""
                          onChange={(e) =>
                            fill({ ...loot, [e.target.value]: 1 })
                          }
                        >
                          <option disabled value="">
                            Выберите награду
                          </option>
                          {Object.entries(names as Record<string, string>)
                            .sort((a, b) => a[1].localeCompare(b[1]))
                            .map(([k, v]) => (
                              <option value={k} key={k}>
                                {v}
                              </option>
                            ))}
                        </select>
                      </label>
                      {Object.entries(loot).map(([k, v]) => (
                        <label key={k} className="pair">
                          {(names as Record<string, string>)[k]}
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={v}
                            onChange={(e) =>
                              fill({ ...loot, [k]: +e.target.value })
                            }
                          />
                        </label>
                      ))}
                    </>
                  )}
                  <button className="primary">Сохранить у себя</button>
                  {user && (
                    <button type="button" onClick={() => addLog(true)}>
                      Сохранить и поделиться
                    </button>
                  )}
                  <p>
                    {user
                      ? "При публикации отправляются миссия, патч, навык, влияние, исход и добыча."
                      : "Отправка в общую статистику доступна после входа."}
                  </p>
                </form>
              )}
              {logs.slice(0, 12).map((l) => (
                <p key={l.id}>
                  {missions.find((m) => m.id === l.mission)?.name || l.mission}{" "}
                  · {l.outcome} ·{" "}
                  {Object.values(l.drops).reduce((a, b) => a + b, 0)} шт.
                </p>
              ))}
            </>
          ) : (
            <>
              <h1>Профиль</h1>
              <p>
                Персонажи сохраняются в этом браузере автоматически. Для
                переноса используйте JSON.
              </p>
              {!db ? (
                <p>Облачная синхронизация пока не подключена.</p>
              ) : user ? (
                <>
                  <p>{user}</p>
                  <button onClick={() => sync(true)}>Сохранить в облаке</button>
                  <button onClick={() => sync(false)}>
                    Загрузить из облака
                  </button>
                  <button onClick={() => db?.auth.signOut()}>Выйти</button>
                </>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const email = new FormData(e.currentTarget).get(
                      "email",
                    ) as string;
                    const r = await db!.auth.signInWithOtp({
                      email,
                      options: {
                        emailRedirectTo: location.origin + location.pathname,
                      },
                    });
                    tell(r.error?.message || "Проверьте почту");
                  }}
                >
                  <input
                    type="email"
                    name="email"
                    required
                    placeholder="Email"
                  />
                  <button className="primary">
                    Войти или зарегистрироваться по ссылке
                  </button>
                </form>
              )}
            </>
          )}
          <footer>
            Источники ·{" "}
            <a href="https://swtor.jedipedia.net/en/crew-skills">Jedipedia</a> /{" "}
            <a href="https://swtor.jedipedia.net/en/galactic-trade-network">
              GTN
            </a>{" "}
            · Предварительная версия
          </footer>
        </article>
      </main>
    </>
  );
}
Promise.all([get("profiles"), get("logs")])
  .then(([a, b]) =>
    createRoot(document.getElementById("root")!).render(
      <App initial={a?.length ? a : [fresh()]} history={b || []} />,
    ),
  )
  .catch(() => {
    document.body.innerText = "Разрешите хранение данных сайта в браузере.";
  });
