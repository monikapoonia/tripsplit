import { useEffect, useState, useCallback } from "react";
import { db } from "./db";
import { MapTab, Photos, Suggest } from "./Extras";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  ResponsiveContainer,
} from "recharts";
import { split, eligible, balances, settle } from "./logic";
const MODES = {
  car: "🚗 Car/Cab",
  bus: "🚌 Bus",
  train: "🚆 Train",
  flight: "✈️ Flight",
  bike: "🏍️ Bike",
  walk: "🚶 Walk",
};
const CATS = ["stay", "food", "transport", "activities", "shopping", "other"],
  COL = ["#4f46e5", "#f59e0b", "#10b981", "#ef4444", "#06b6d4", "#a855f7"];
const today = () => new Date().toISOString().slice(0, 10);

export default function App() {
  const [id, setId] = useState(localStorage.tid);
  return id ? (
    <Trip
      id={id}
      out={() => {
        delete localStorage.tid;
        setId(null);
      }}
    />
  ) : (
    <Home
      go={(i) => {
        localStorage.tid = i;
        setId(i);
      }}
    />
  );
}

function Home({ go }) {
  const [f, setF] = useState({ cur: "INR" }),
    [code, setCode] = useState(
      new URLSearchParams(location.search).get("code") || "",
    ),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const run = (fn) => async () => {
    setErr("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr(e.message || "Something went wrong");
    }
    setBusy(false);
  };
  const create = run(async () => {
    if (!(f.name && f.origin && f.dest && f.me))
      throw Error("Fill trip name, origin, destination and your name");
    const { data: t, error } = await db
      .from("trips")
      .insert({
        name: f.name,
        origin: f.origin,
        destination: f.dest,
        start_date: f.start || null,
        end_date: f.end || null,
        currency: f.cur,
        code: Math.random().toString(36).slice(2, 8).toUpperCase(),
      })
      .select()
      .single();
    if (error) throw error;
    const { data: m } = await db
      .from("members")
      .insert({ trip_id: t.id, name: f.me, role: "admin" })
      .select()
      .single();
    await db.from("stops").insert([
      { trip_id: t.id, name: f.origin, pos: 0 },
      { trip_id: t.id, name: f.dest, pos: 1e6 },
    ]);
    localStorage["me_" + t.id] = m.id;
    go(t.id);
  });
  const join = run(async () => {
    if (!(code && f.me)) throw Error("Enter the join code and your name");
    const { data: t } = await db
      .from("trips")
      .select()
      .eq("code", code.trim().toUpperCase())
      .maybeSingle();
    if (!t) throw Error("No trip with that code");
    const { data: m } = await db
      .from("members")
      .insert({
        trip_id: t.id,
        name: f.me,
        ...(f.jd ? { joined_at: f.jd + "T00:00:00Z" } : {}),
      })
      .select()
      .single();
    localStorage["me_" + t.id] = m.id;
    go(t.id);
  });
  return (
    <main>
      <h2>🧭 TripSplit</h2>
      <div className="card">
        <h3>Your name</h3>
        <input placeholder="e.g. Aman" onChange={set("me")} />
      </div>
      <div className="card">
        <h3>Create a trip</h3>
        <input placeholder="Trip name" onChange={set("name")} />
        <div className="row">
          <input placeholder="Origin" onChange={set("origin")} />
          <input placeholder="Destination" onChange={set("dest")} />
        </div>
        <div className="row">
          <input type="date" onChange={set("start")} />
          <input type="date" onChange={set("end")} />
          <select value={f.cur} onChange={set("cur")}>
            {["INR", "USD", "EUR", "GBP", "AED"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <button disabled={busy} onClick={create}>
          {busy ? "Please wait…" : "Create trip"}
        </button>
      </div>
      <div className="card">
        <h3>Join with a code</h3>
        <input
          placeholder="Join code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <small>Joined the trip on (optional, empty = today)</small>
        <input type="date" onChange={set("jd")} />
        <button disabled={busy} onClick={join}>
          Join trip
        </button>
      </div>
      {err && <p className="neg">⚠️ {err}</p>}
    </main>
  );
}

function Trip({ id, out }) {
  const [d, setD] = useState(null),
    [tab, setTab] = useState("route"),
    [err, setErr] = useState("");
  const me = localStorage["me_" + id];
  const load = useCallback(async () => {
    try {
      const q = (t, o) => db.from(t).select().eq("trip_id", id).order(o);
      const [t, m, s, e, p] = await Promise.all([
        db.from("trips").select().eq("id", id).single(),
        q("members", "joined_at"),
        q("stops", "pos"),
        q("expenses", "date"),
        q("photos", "created_at"),
      ]);
      if (t.error) throw t.error;
      setD({ t: t.data, ms: m.data, ss: s.data, es: e.data, ph: p.data || [] });
      setErr("");
    } catch (x) {
      setErr("Could not load trip. Check your connection and refresh.");
    }
  }, [id]);
  useEffect(() => {
    load();
    const ch = db.channel("t" + id);
    ["trips", "members", "stops", "expenses", "photos"].forEach((t) =>
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table: t },
        load,
      ),
    );
    ch.subscribe();
    const iv = setInterval(load, 15000);
    return () => {
      db.removeChannel(ch);
      clearInterval(iv);
    };
  }, [load]);
  if (err && !d)
    return (
      <main>
        <p className="neg">{err}</p>
        <button onClick={out}>Back</button>
      </main>
    );
  if (!d)
    return (
      <main>
        <p>Loading trip…</p>
      </main>
    );
  const { t, ms, ss, es, ph } = d,
    mm = ms.find((m) => m.id === me),
    admin = mm?.role === "admin",
    name = (i) => ms.find((m) => m.id === i)?.name || "?";
  const fmt = (p) =>
      (p / 100).toLocaleString("en-IN", {
        style: "currency",
        currency: t.currency,
      }),
    P = { t, ms, ss, es, ph, me, admin, name, fmt, load };
  return (
    <main>
      <div className="row">
        <div>
          <h2 style={{ margin: 0 }}>{t.name}</h2>
          <small>
            {t.origin} → {t.destination} · code <b>{t.code}</b>
            {t.closed && " · CLOSED"}
          </small>
        </div>
        <button className="g s" onClick={out}>
          Switch
        </button>
      </div>
      <button
        className="g"
        onClick={() =>
          navigator.clipboard?.writeText(`${location.origin}?code=${t.code}`)
        }
      >
        📋 Copy invite link
      </button>
      {err && <p className="neg">⚠️ {err}</p>}
      {tab === "route" && <Route {...P} />}
      {tab === "exp" && <Expenses {...P} />}
      {tab === "bal" && <Balances {...P} />}
      {tab === "sum" && <Summary {...P} />}
      {tab === "map" && <MapTab {...P} />}
      {tab === "pic" && <Photos {...P} />}
      <div className="tabs">
        {[
          ["route", "📍 Route"],
          ["map", "🗺️ Map"],
          ["exp", "💸 Spend"],
          ["bal", "⚖️ Balance"],
          ["sum", "📊 Summary"],
          ["pic", "📸 Photos"],
        ].map(([k, l]) => (
          <button
            key={k}
            className={tab === k ? "on" : ""}
            onClick={() => setTab(k)}
          >
            {l}
          </button>
        ))}
      </div>
    </main>
  );
}

const upd = (t, id, v, load) => db.from(t).update(v).eq("id", id).then(load);
function Route({ t, ss, load, admin }) {
  const [nn, setNn] = useState(""),
    [after, setAfter] = useState(ss[0]?.id);
  const add = async () => {
    if (!nn) return;
    const i = ss.findIndex((s) => s.id === (after || ss[0].id)),
      a = ss[i],
      b = ss[i + 1];
    await db
      .from("stops")
      .insert({
        trip_id: t.id,
        name: nn,
        pos: b ? (a.pos + b.pos) / 2 : a.pos + 1,
      });
    setNn("");
    load();
  };
  const move = async (i, dir) => {
    const a = ss[i],
      b = ss[i + dir];
    if (!b) return;
    await Promise.all([
      db.from("stops").update({ pos: b.pos }).eq("id", a.id),
      db.from("stops").update({ pos: a.pos }).eq("id", b.id),
    ]);
    load();
  };
  return (
    <>
      {ss.map((s, i) => (
        <div key={s.id}>
          <div className="card">
            <div className="row">
              <b className="s">
                {i === 0 ? "🟢" : i === ss.length - 1 ? "🏁" : "📍"}
              </b>
              <input
                defaultValue={s.name}
                onBlur={(e) =>
                  upd(
                    "stops",
                    s.id,
                    { name: e.target.value, lat: null, lng: null },
                    load,
                  )
                }
              />
              <button className="g s" onClick={() => move(i, -1)}>
                ↑
              </button>
              <button className="g s" onClick={() => move(i, 1)}>
                ↓
              </button>
              {i > 0 && i < ss.length - 1 && (
                <button
                  className="g s"
                  onClick={() =>
                    confirm("Remove stop?") &&
                    db.from("stops").delete().eq("id", s.id).then(load)
                  }
                >
                  ✕
                </button>
              )}
            </div>
            <div className="row">
              <input
                type="datetime-local"
                title="Arrive"
                defaultValue={s.arrive || ""}
                onBlur={(e) =>
                  upd("stops", s.id, { arrive: e.target.value || null }, load)
                }
              />
              <input
                type="datetime-local"
                title="Depart"
                defaultValue={s.depart || ""}
                onBlur={(e) =>
                  upd("stops", s.id, { depart: e.target.value || null }, load)
                }
              />
            </div>
            <div className="row">
              <input
                type="number"
                placeholder="Stay (hours)"
                defaultValue={s.stay_hours || ""}
                onBlur={(e) =>
                  upd(
                    "stops",
                    s.id,
                    { stay_hours: e.target.value || null },
                    load,
                  )
                }
              />
              <input
                placeholder="Notes"
                defaultValue={s.notes || ""}
                onBlur={(e) =>
                  upd("stops", s.id, { notes: e.target.value }, load)
                }
              />
            </div>
            <Suggest s={s} ss={ss} t={t} load={load} />
          </div>
          {i < ss.length - 1 && (
            <div className="row" style={{ padding: "0 20px" }}>
              ↓
              <select
                value={s.mode}
                onChange={(e) =>
                  upd("stops", s.id, { mode: e.target.value }, load)
                }
              >
                {Object.entries(MODES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      ))}
      <div className="card">
        <h3>Add a stop</h3>
        <input
          placeholder="Stop name"
          value={nn}
          onChange={(e) => setNn(e.target.value)}
        />
        <select value={after} onChange={(e) => setAfter(e.target.value)}>
          {ss.slice(0, -1).map((s) => (
            <option key={s.id} value={s.id}>
              After {s.name}
            </option>
          ))}
        </select>
        <button onClick={add}>Add stop</button>
      </div>
    </>
  );
}

function Expenses({ t, ms, es, me, admin, name, fmt, load }) {
  const [x, setX] = useState({
      title: "",
      amount: "",
      cat: "food",
      date: today(),
      paid: me,
      type: "equal",
      fixed: false,
    }),
    [sel, setSel] = useState(null),
    [ex, setEx] = useState({}),
    [err, setErr] = useState("");
  const picked =
      sel || Object.fromEntries(ms.map((m) => [m.id, eligible(m, x.date)])),
    ids = ms.filter((m) => picked[m.id]).map((m) => m.id);
  const save = async () => {
    const amt = Math.round(parseFloat(x.amount) * 100);
    setErr("");
    if (!x.title || !(amt > 0) || !ids.length)
      return setErr("Enter a title, a positive amount and at least one person");
    let shares;
    if (x.type === "equal") shares = split(amt, ids);
    else {
      shares = Object.fromEntries(
        ids.map((i) => [i, Math.round(parseFloat(ex[i] || 0) * 100)]),
      );
      if (Object.values(shares).reduce((a, b) => a + b, 0) !== amt)
        return setErr("Exact amounts must add up to the total");
    }
    const { error } = await db
      .from("expenses")
      .insert({
        trip_id: t.id,
        title: x.title,
        amount: amt,
        category: x.cat,
        date: x.date,
        paid_by: x.paid,
        shares,
        fixed: x.fixed,
      });
    if (error) return setErr(error.message);
    setX({ ...x, title: "", amount: "" });
    setSel(null);
    setEx({});
    load();
  };
  return (
    <>
      {!t.closed ? (
        <div className="card">
          <h3>Add expense</h3>
          <input
            placeholder="Title"
            value={x.title}
            onChange={(e) => setX({ ...x, title: e.target.value })}
          />
          <div className="row">
            <input
              type="number"
              inputMode="decimal"
              placeholder="Amount"
              value={x.amount}
              onChange={(e) => setX({ ...x, amount: e.target.value })}
            />
            <select
              value={x.cat}
              onChange={(e) => setX({ ...x, cat: e.target.value })}
            >
              {CATS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="row">
            <input
              type="date"
              value={x.date}
              onChange={(e) => {
                setX({ ...x, date: e.target.value });
                setSel(null);
              }}
            />
            <select
              value={x.paid}
              onChange={(e) => setX({ ...x, paid: e.target.value })}
            >
              {ms.map((m) => (
                <option key={m.id} value={m.id}>
                  Paid by {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <select
              value={x.type}
              onChange={(e) => setX({ ...x, type: e.target.value })}
            >
              <option value="equal">Split equally</option>
              <option value="exact">Exact amounts</option>
            </select>
            <label className="row">
              <input
                type="checkbox"
                className="s"
                style={{ width: "auto" }}
                checked={x.fixed}
                onChange={(e) => setX({ ...x, fixed: e.target.checked })}
              />
              Fixed / pre-booked
            </label>
          </div>
          {ms.map((m) => {
            const ok = eligible(m, x.date);
            return (
              <div className="row" key={m.id}>
                <label className="row">
                  <input
                    type="checkbox"
                    style={{ width: "auto" }}
                    className="s"
                    checked={!!picked[m.id]}
                    disabled={!ok && !admin}
                    onChange={(e) =>
                      setSel({ ...picked, [m.id]: e.target.checked })
                    }
                  />
                  {m.name}
                  {!ok && (
                    <small>
                      (not on trip that day{admin ? " – admin can include" : ""}
                      )
                    </small>
                  )}
                </label>
                {x.type === "exact" && picked[m.id] && (
                  <input
                    type="number"
                    placeholder="₹"
                    value={ex[m.id] || ""}
                    onChange={(e) => setEx({ ...ex, [m.id]: e.target.value })}
                  />
                )}
              </div>
            );
          })}
          {err && <p className="neg">{err}</p>}
          <button onClick={save}>Add expense</button>
        </div>
      ) : (
        <p>Trip is closed – no new expenses.</p>
      )}
      {!es.length && (
        <p>
          <small>No expenses yet. Add the first one above.</small>
        </p>
      )}
      {[...es].reverse().map((e) => (
        <div className="card row" key={e.id}>
          <div>
            <b>{e.title}</b>
            {e.fixed && " 📌"}
            <br />
            <small>
              {e.category} · {e.date} · {name(e.paid_by)} paid ·{" "}
              {Object.keys(e.shares).length} people
            </small>
          </div>
          <b className="s">{fmt(e.amount)}</b>
          {admin && !t.closed && (
            <button
              className="g s"
              onClick={() =>
                confirm("Delete?") &&
                db.from("expenses").delete().eq("id", e.id).then(load)
              }
            >
              ✕
            </button>
          )}
        </div>
      ))}
    </>
  );
}

function Balances({ t, ms, es, admin, fmt, load }) {
  const b = balances(ms, es);
  return (
    <>
      {ms.map((m) => (
        <div className="card" key={m.id}>
          <div className="row">
            <div>
              <b>{m.name}</b> {m.role === "admin" && "👑"}
              <br />
              <small>
                joined {m.joined_at.slice(0, 10)}
                {m.left_at && ` · left ${m.left_at.slice(0, 10)}`}
              </small>
            </div>
            <b className={b[m.id] >= 0 ? "pos s" : "neg s"}>
              {b[m.id] >= 0 ? "is owed " : "owes "}
              {fmt(Math.abs(b[m.id]))}
            </b>
          </div>
          {admin && !t.closed && (
            <div className="row">
              <button
                className="g"
                onClick={() => {
                  const v = prompt(
                    "Join date (YYYY-MM-DD)",
                    m.joined_at.slice(0, 10),
                  );
                  /^\d{4}-\d{2}-\d{2}$/.test(v || "") &&
                    upd("members", m.id, { joined_at: v + "T00:00:00Z" }, load);
                }}
              >
                Set join date
              </button>
              <button
                className="g"
                onClick={() => {
                  if (m.left_at)
                    return upd("members", m.id, { left_at: null }, load);
                  const v = prompt(
                    "Left on (YYYY-MM-DD). Not charged for expenses after this date.",
                    new Date().toISOString().slice(0, 10),
                  );
                  /^\d{4}-\d{2}-\d{2}$/.test(v || "") &&
                    upd("members", m.id, { left_at: v + "T00:00:00Z" }, load);
                }}
              >
                {m.left_at ? "Mark active" : "Set leave date"}
              </button>
              {m.role !== "admin" && (
                <button
                  className="g"
                  onClick={() => upd("members", m.id, { role: "admin" }, load)}
                >
                  Make admin
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </>
  );
}

function Summary({ t, ms, es, admin, name, fmt, load }) {
  const total = es.reduce((a, e) => a + e.amount, 0),
    paid = {},
    used = {},
    cat = {},
    day = {};
  ms.forEach((m) => {
    paid[m.id] = 0;
    used[m.id] = 0;
  });
  es.forEach((e) => {
    paid[e.paid_by] += e.amount;
    Object.entries(e.shares).forEach(([k, v]) => (used[k] += v));
    cat[e.category] = (cat[e.category] || 0) + e.amount;
    day[e.date] = (day[e.date] || 0) + e.amount;
  });
  const plan = settle(balances(ms, es)),
    catD = Object.entries(cat).map(([n, v]) => ({ n, v: v / 100 })),
    dayD = Object.keys(day)
      .sort()
      .map((k) => ({ n: k.slice(5), v: day[k] / 100 }));
  return (
    <>
      {admin && !t.closed && (
        <button
          onClick={() =>
            confirm("Close trip and settle? This locks expenses.") &&
            upd("trips", t.id, { closed: true }, load)
          }
        >
          🔒 Close trip & settle
        </button>
      )}
      {!t.closed && (
        <small>Live preview – final once the admin closes the trip.</small>
      )}
      <div className="card">
        <h3>Total: {fmt(total)}</h3>
        {!es.length && <small>No expenses yet.</small>}
      </div>
      <div className="card">
        <h3>Paid vs consumed</h3>
        {ms.map((m) => (
          <div className="row" key={m.id}>
            <span>{m.name}</span>
            <span>paid {fmt(paid[m.id])}</span>
            <span>used {fmt(used[m.id])}</span>
          </div>
        ))}
      </div>
      {es.length > 0 && (
        <>
          <div className="card">
            <h3>By category</h3>
            <ResponsiveContainer height={200}>
              <PieChart>
                <Pie data={catD} dataKey="v" nameKey="n" label>
                  {catD.map((_, i) => (
                    <Cell key={i} fill={COL[i % 6]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="card">
            <h3>Day-wise spend</h3>
            <ResponsiveContainer height={180}>
              <BarChart data={dayD}>
                <XAxis dataKey="n" />
                <Tooltip />
                <Bar dataKey="v" fill="#4f46e5" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
      <div className="card">
        <h3>
          Settlement ({plan.length} payment{plan.length !== 1 && "s"})
        </h3>
        {!plan.length && <small>All settled 🎉</small>}
        {plan.map((p, i) => (
          <p key={i}>
            <b>{name(p.from)}</b> pays <b>{name(p.to)}</b> {fmt(p.amt)}
          </p>
        ))}
      </div>
    </>
  );
}
