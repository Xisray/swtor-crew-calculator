import { gradeAt } from "./engine";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { get, set, setMany } from "idb-keyval";
import {
  careers,
  servers,
  fetchData,
  fresh,
  valid,
  localStats,
  type Log,
} from "./storage";
import { materials } from "./grade";
import type { Profile, solve } from "./engine";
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
    [open, expand] = useState(false);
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

    pick("");
    fill({});
    choose(-1);
    fetchData(p)
      .then((v) => {
        if (!active) return;
        update(v);
      })
      .catch((e) => {
        if (active) error(e.message);
      });
    return () => {
      active = false;
    };
  }, [p.server, p.craft, p.gather, p.mission, refresh]);
  useEffect(() => {
    result(undefined);
    choose(-1);
    if (!loaded || !valid(p)) return;
    const w = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    const personal = localStats(logs.filter((l) => l.patch === loaded.patch));
    const samples = personal;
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
  }, [loaded, p, logs]);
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
  function exportOne(all = false) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            all ? { version: 1, profiles: list, logs } : p,
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = all ? "orbita-backup.json" : "crew-" + p.name + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function upload(f?: File) {
    if (!f) return;
    try {
      const a = JSON.parse(await f.text());
      if (a?.version === 1) {
        const id = (x: unknown) =>
          typeof x === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(x);
        if (
          !Array.isArray(a.profiles) ||
          !a.profiles.every((v: Profile) => valid(v) && id(v.id)) ||
          !Array.isArray(a.logs) ||
          !a.logs.every(
            (v: Log) =>
              id(v.id) &&
              typeof v.patch === "string" &&
              typeof v.mission === "string" &&
              ["fail", "normal", "critical"].includes(v.outcome) &&
              v.drops &&
              typeof v.drops === "object" &&
              Object.entries(v.drops).every(
                ([k, n]) =>
                  /^\d+$/.test(k) && Number.isInteger(n) && n >= 0 && n <= 999,
              ),
          )
        )
          throw Error();
        function merge<T extends { id: string }>(current: T[], incoming: T[]) {
          return [
            ...new Map(
              [...incoming, ...current].map((x) => [x.id, x]),
            ).values(),
          ];
        }
        const profiles = merge(list, a.profiles),
          entries = merge(logs, a.logs);
        await setMany([
          ["profiles", profiles],
          ["logs", entries],
        ]);
        setList(profiles);
        record(entries);
        tell(
          "Добавлено персонажей: " +
            (profiles.length - list.length) +
            ", записей: " +
            (entries.length - logs.length),
        );
        return;
      }
      if (!valid(a)) throw Error();
      select({ ...a, id: crypto.randomUUID() });
    } catch {
      tell("Не удалось импортировать JSON. Проверьте файл и свободное место.");
    }
  }
  async function addLog() {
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
    const next = [log, ...logs];
    try {
      await set("logs", next);
    } catch {
      return tell("Не удалось сохранить запись в браузере");
    }
    record(next);
    fill({});
    tell("Результат сохранён в журнале");
  }
  function navigate(x: string) {
    show(x);
    expand(false);
    tell("");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (chosen >= 0)
      document.getElementById("route")?.scrollIntoView({ block: "start" });
  }, [chosen]);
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
          {["Планы", "Журнал", "Данные"].map((x) => (
            <button
              key={x}
              className={x === page ? "active" : ""}
              onClick={() => {
                navigate(x);
                tell("");
              }}
            >
              {x}
            </button>
          ))}
        </nav>
      </header>
      <main>
        <button
          className="toggle"
          aria-expanded={open}
          onClick={() => expand(!open)}
        >
          <span>
            {p.name} · {p.craft}
          </span>
          <b>{open ? "Свернуть −" : "Настроить ＋"}</b>
        </button>
        <aside className={open ? "open" : ""}>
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
          <div className="line tools">
            <button onClick={() => exportOne()}>↓ Экспорт</button>
            <label className="link">
              ↑ Импорт
              <input
                hidden
                id="file"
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
            <div className="grades">
              {loaded.data.missions.map((a, i) => (
                <small key={i}>
                  {i ? "Сбор" : "Миссии"} · Grade {gradeAt(a, p.levels[i + 1])}
                </small>
              ))}
            </div>
          )}
          <hr />
          <div className="line">
            <b>Компаньоны · {p.crew.length}</b>
            <span>
              <button
                aria-label="Убрать компаньона"
                disabled={p.crew.length === 1}
                onClick={() => edit({ crew: p.crew.slice(0, -1) })}
              >
                −
              </button>
              <button
                aria-label="Добавить компаньона"
                onClick={() => edit({ crew: [...p.crew, 50] })}
              >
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
            Оценки наград, включая Grade 11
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
          <button className="toggle primary" onClick={() => navigate(page)}>
            Готово
          </button>
        </aside>
        <article>
          <div className="line bar">
            <small>
              {loaded ? (
                <>
                  {loaded.offline ? "Кеш · " : ""}GTN / {p.server}
                  <span className="stamp">
                    {new Date(loaded.asOf).toLocaleString("ru-RU", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}{" "}
                    · {loaded.patch}
                  </span>
                </>
              ) : (
                err || "Загружаем рынок и профессии…"
              )}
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
                  {p.craft} · Бюджет {fmt(p.budget)} кр.
                </p>
              </section>
              <div className="line section">
                <b>Ожидаемая прибыль</b>
                <small>За один запуск · после сборов</small>
              </div>
              <div className="cards">
                {plans?.map((q, i) => (
                  <button
                    key={i}
                    className={"card " + (chosen === i ? "on" : "")}
                    disabled={!q.rows.length}
                    aria-pressed={i === chosen}
                    onClick={() => {
                      choose(i);
                      if (chosen === i)
                        document.getElementById("route")?.scrollIntoView();
                    }}
                  >
                    <div className="cap">
                      <svg
                        aria-hidden="true"
                        width="23"
                        height="23"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        strokeWidth="1.7"
                      >
                        <path
                          d={
                            [
                              "M14 2 4 14h7l-1 8 10-13h-7Z",
                              "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11ZM17 3v6m-3-3h6",
                              "M3 19 10 12l4 4 7-11M14 5h7v7",
                              "M2 9l5-6h10l5 6-10 12ZM2 9h20M12 21 8 9l4-6 4 6Z",
                            ][i]
                          }
                        />
                      </svg>
                      <small>
                        {
                          [
                            "до 15 мин",
                            "от 15 мин",
                            "без лимита",
                            "без покупок",
                          ][i]
                        }
                      </small>
                      <span>{chosen === i ? "✓" : "↗"}</span>
                    </div>
                    <h3>{q.title}</h3>
                    <strong>
                      {q.rows.length ? "+" + fmt(q.gain) : "Нет вариантов"}{" "}
                      {q.rows.length > 0 && <em>кр.</em>}
                    </strong>
                    <div className="metrics">
                      {q.rows.length ? (
                        <>
                          <span>
                            Время<b>{dur(q.seconds)}</b>
                          </span>
                          <span>
                            Затраты<b>{fmt(q.spent)} кр.</b>
                          </span>
                          <span>
                            Экипаж
                            <b>
                              {q.rows.length} / {p.crew.length}
                            </b>
                          </span>
                        </>
                      ) : (
                        <span>Измените бюджет или состав экипажа</span>
                      )}
                    </div>
                    {q.rows.some((x) => x.source.includes("Гипотеза")) && (
                      <small>Оценка по гипотезе</small>
                    )}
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
                  <div id="route" className="line">
                    <h2>{plan.title}</h2>
                    <button
                      onClick={() =>
                        document.querySelector(".cards")?.scrollIntoView()
                      }
                    >
                      ↑ К путям
                    </button>
                  </div>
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
                              navigate("Журнал");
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
              <p>Записей в этом браузере · {logs.length}</p>
              {mission && (
                <form
                  className="task"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addLog();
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
                  <button className="primary">Сохранить результат</button>
                  <p>
                    Результат останется в браузере и уточнит прогноз этой
                    миссии.
                  </p>
                </form>
              )}
              {logs.slice(0, 12).map((l) => (
                <p className="entry" key={l.id}>
                  {missions.find((m) => m.id === l.mission)?.name || l.mission}{" "}
                  ·{" "}
                  {l.outcome === "fail"
                    ? "Провал"
                    : l.outcome === "critical"
                      ? "Крит"
                      : "Успех"}{" "}
                  · {Object.values(l.drops).reduce((a, b) => a + b, 0)} шт.
                </p>
              ))}
            </>
          ) : (
            <>
              <h1>Данные на устройстве</h1>
              <div className="task">
                <h3>Резервная копия</h3>
                <p>
                  Персонажей — {list.length} · Записей в журнале — {logs.length}
                </p>
                <p>
                  Создайте копию перед очисткой браузера или переносом на другое
                  устройство. Импорт добавляет только отсутствующие записи из
                  копии. Отдельный JSON персонажа добавит его как нового.
                </p>
                <button className="primary" onClick={() => exportOne(true)}>
                  Скачать всё в JSON
                </button>
                <button
                  onClick={() => document.getElementById("file")?.click()}
                >
                  Импортировать JSON
                </button>
              </div>
              <div className="task">
                <h3>Локальное хранение</h3>
                <p>
                  Имена, бюджет, настройки и результаты миссий остаются в
                  браузере. Для обновления цен и профессий используются открытые
                  данные Jedipedia.
                </p>
              </div>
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

if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./offline.js").catch(() => {});
