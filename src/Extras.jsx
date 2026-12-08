import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { db } from "./db";

const geo = async (n) => {
  try {
    const r = await fetch(
      "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
        encodeURIComponent(n),
    );
    const j = await r.json();
    return j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : null;
  } catch {
    return null;
  }
};
const km = (a, b) => {
  const r = (x) => (x * Math.PI) / 180,
    h =
      Math.sin(r(b.lat - a.lat) / 2) ** 2 +
      Math.cos(r(a.lat)) *
        Math.cos(r(b.lat)) *
        Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
};

export function MapTab({ ss, load }) {
  const el = useRef(),
    key = ss.map((s) => [s.id, s.name, s.lat, s.lng, s.mode]).join();
  useEffect(() => {
    let dead = false;
    (async () => {
      const miss = ss.filter((s) => s.lat == null);
      for (const s of miss) {
        const g = await geo(s.name);
        if (dead) return;
        if (g) await db.from("stops").update(g).eq("id", s.id);
        await new Promise((r) => setTimeout(r, 1100));
      }
      if (miss.length && !dead) load();
    })();
    return () => {
      dead = true;
    };
  }, [key]);
  useEffect(() => {
    const pts = ss.filter((s) => s.lat != null),
      m = L.map(el.current).setView([22, 79], 4);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
    }).addTo(m);
    ss.forEach((s, i) => {
      const n = ss[i + 1];
      if (n && s.lat != null && n.lat != null)
        L.polyline(
          [
            [s.lat, s.lng],
            [n.lat, n.lng],
          ],
          { color: "#4f46e5", dashArray: s.mode === "flight" ? "6 8" : null },
        ).addTo(m);
    });
    pts.forEach((s) =>
      L.circleMarker([s.lat, s.lng], {
        radius: 8,
        color: "#4f46e5",
        fillOpacity: 0.9,
      })
        .addTo(m)
        .bindTooltip(s.name, { permanent: true, direction: "top" }),
    );
    if (pts.length)
      m.fitBounds(
        pts.map((s) => [s.lat, s.lng]),
        { padding: [40, 40], maxZoom: 9 },
      );
    return () => m.remove();
  }, [key]);
  const legs = ss
    .slice(0, -1)
    .map((s, i) =>
      ss[i + 1].lat != null && s.lat != null
        ? `${s.name} → ${ss[i + 1].name}: ~${km(s, ss[i + 1])} km (straight line)`
        : null,
    )
    .filter(Boolean);
  return (
    <div className="card">
      <div ref={el} style={{ height: 360, borderRadius: 10 }} />
      {ss.some((s) => s.lat == null) && (
        <small>Locating stops on the map…</small>
      )}
      {legs.map((l) => (
        <div key={l}>
          <small>{l}</small>
        </div>
      ))}
    </div>
  );
}

export function Suggest({ s, ss, t, load }) {
  const [b, setB] = useState(false),
    [e, setE] = useState("");
  const go = async () => {
    setB(true);
    setE("");
    try {
      const i = ss.findIndex((x) => x.id === s.id),
        p = ss[i - 1];
      const r = await fetch("/api/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place: s.name,
          from: p?.name,
          mode: p?.mode,
          trip: t.name,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw 0;
      await db.from("stops").update({ suggest: j.text }).eq("id", s.id);
      load();
    } catch {
      setE("AI suggestions unavailable right now.");
    }
    setB(false);
  };
  return (
    <div>
      {s.suggest && (
        <p style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{s.suggest}</p>
      )}
      {e && <small className="neg">{e}</small>}
      <button className="g" disabled={b} onClick={go}>
        {b
          ? "Thinking…"
          : s.suggest
            ? "✨ Refresh suggestions"
            : "✨ AI suggestions"}
      </button>
    </div>
  );
}

const shrink = (f) =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onerror = no;
    i.onload = () => {
      const k = Math.min(1, 1280 / Math.max(i.width, i.height)),
        c = document.createElement("canvas");
      c.width = i.width * k;
      c.height = i.height * k;
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
      c.toBlob(ok, "image/jpeg", 0.8);
    };
    i.src = URL.createObjectURL(f);
  });
export function Photos({ t, ph, me, name, admin, load }) {
  const [b, setB] = useState(false),
    [err, setErr] = useState(""),
    [cap, setCap] = useState(""),
    [big, setBig] = useState(null);
  const up = async (e) => {
    const fs = [...e.target.files];
    e.target.value = "";
    setB(true);
    setErr("");
    try {
      for (const f of fs) {
        const blob = await shrink(f),
          path = `${t.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await db.storage
          .from("photos")
          .upload(path, blob, { contentType: "image/jpeg" });
        if (error) throw error;
        const url = db.storage.from("photos").getPublicUrl(path).data.publicUrl;
        const r = await db
          .from("photos")
          .insert({ trip_id: t.id, url, path, uploader: me, caption: cap });
        if (r.error) throw r.error;
      }
      setCap("");
      load();
    } catch (x) {
      setErr("Upload failed: " + (x.message || "try again"));
    }
    setB(false);
  };
  const del = async (p) => {
    if (!confirm("Delete photo?")) return;
    await db.storage.from("photos").remove([p.path]);
    await db.from("photos").delete().eq("id", p.id);
    load();
  };
  return (
    <>
      <div className="card">
        <h3>Trip photos</h3>
        <input
          placeholder="Caption (optional)"
          value={cap}
          onChange={(e) => setCap(e.target.value)}
        />
        <label>
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={up}
            disabled={b}
          />
          <span
            className="btn"
            style={{
              display: "block",
              textAlign: "center",
              background: "#4f46e5",
              color: "#fff",
              padding: 10,
              borderRadius: 9,
              fontWeight: 600,
            }}
          >
            {b ? "Uploading…" : "📸 Add photos"}
          </span>
        </label>
        {err && <p className="neg">{err}</p>}
      </div>
      {!ph.length && <small>No photos yet. Be the first to share one!</small>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        {[...ph].reverse().map((p) => (
          <div key={p.id} className="card" style={{ margin: 0, padding: 6 }}>
            <img
              src={p.url}
              loading="lazy"
              style={{
                width: "100%",
                aspectRatio: "1",
                objectFit: "cover",
                borderRadius: 8,
              }}
              onClick={() => setBig(p.url)}
            />
            <small>
              {name(p.uploader)}
              {p.caption && ` · ${p.caption}`}
            </small>
            {(admin || p.uploader === me) && (
              <button className="g" onClick={() => del(p)}>
                Delete
              </button>
            )}
          </div>
        ))}
      </div>
      {big && (
        <div
          onClick={() => setBig(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "#000d",
            display: "grid",
            placeItems: "center",
            zIndex: 9,
          }}
        >
          <img src={big} style={{ maxWidth: "95%", maxHeight: "90%" }} />
        </div>
      )}
    </>
  );
}
