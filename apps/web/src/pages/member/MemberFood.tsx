import { useEffect, useMemo, useState } from "react";
import { api, readCache } from "../../lib/api";
import { parseFoodQuery } from "../../lib/foodPortion";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, useConfirm } from "../../components/ui";

const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;

type FoodRow = {
  id: string;
  loggedOn: string;
  meal: string;
  name: string;
  grams: number | null;
  calories: number | null;
  proteinG: number | null;
  confidence?: string | null;
  estimateSource?: string | null;
};

type LiveEstimate = {
  calories: number;
  proteinG: number;
  grams: number;
  confidence: "high" | "medium" | "low";
  caption: string;
};

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

function oneDecimal(value: number) {
  return Math.round(value * 10) / 10;
}

export function MemberFood() {
  const [rows, setRows] = useState<FoodRow[]>(() => readCache<FoodRow[]>("/member/food") ?? []);
  const [loggedOn, setLoggedOn] = useState(todayKey);
  const [meal, setMeal] = useState<(typeof MEALS)[number]>("breakfast");
  const [query, setQuery] = useState("");
  const [live, setLive] = useState<LiveEstimate | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(() => readCache<FoodRow[]>("/member/food") !== undefined);
  const confirmAction = useConfirm();
  const parsed = useMemo(() => parseFoodQuery(query), [query]);

  function load() {
    return api<FoodRow[]>("/member/food").then(setRows);
  }

  useEffect(() => { load().then(() => setReady(true)).catch((e) => { setErr(e.message); setReady(true); }); }, []);

  useEffect(() => {
    if (parsed.error) {
      setLive(null);
      setCalculating(false);
      setLiveMessage(parsed.error);
      return;
    }
    if (!parsed.name) {
      setLive(null);
      setCalculating(false);
      setLiveMessage("");
      return;
    }
    const text = query.trim();
    setCalculating(true);
    const timer = window.setTimeout(() => {
      api<LiveEstimate>("/member/food/estimate", { method: "POST", body: JSON.stringify({ text }) })
        .then((next) => {
          setLive(next);
          setLiveMessage(next.caption);
        })
        .catch((error) => {
          setLive(null);
          setLiveMessage(error instanceof Error ? error.message : "Couldn't estimate that food.");
        })
        .finally(() => setCalculating(false));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [query, parsed.error, parsed.name]);

  const groups = useMemo(() => {
    const map = new Map<string, FoodRow[]>();
    for (const row of rows) {
      const key = fmt(row.loggedOn, "yyyy-MM-dd");
      const list = map.get(key) || [];
      list.push(row);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [rows]);

  const dayRows = rows.filter((row) => fmt(row.loggedOn, "yyyy-MM-dd") === loggedOn);
  const dayKcal = dayRows.reduce((sum, row) => sum + (row.calories ?? 0), 0);
  const dayProtein = oneDecimal(dayRows.reduce((sum, row) => sum + (row.proteinG ?? 0), 0));
  const daySkipped = dayRows.some((row) => row.calories == null || row.proteinG == null);
  const caption = calculating ? "Calculating…" : liveMessage;

  async function save() {
    setErr("");
    if (parsed.error) {
      setErr(parsed.error);
      return;
    }
    if (!parsed.name) {
      setErr("Type a food to estimate it.");
      return;
    }
    try {
      await api("/member/food", {
        method: "POST",
        body: JSON.stringify({ loggedOn, meal, text: query.trim(), notes: null }),
      });
      setQuery("");
      setLive(null);
      setLiveMessage("");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save this meal");
    }
  }

  return (
    <div className="page-shell">
      <PageHeader kicker="Nutrition" title="Diet Plan" description="This is your nutritional diet log. Your trainer can view it, and only you can change it." />
      <p className="muted">This log is for tracking. Values are estimates, not medical or dietitian advice.</p>
      {err ? <div className="flash">{err}</div> : null}
      <div className="section-grid two">
      <SectionCard title="Add a meal">
        <div className="field-grid">
        <label className="field"><span>Date</span><input type="date" value={loggedOn} onChange={(e) => setLoggedOn(e.target.value)} /></label>
        <label className="field">
          <span>Meal</span>
          <select value={meal} onChange={(e) => setMeal(e.target.value as (typeof MEALS)[number])}>
            {MEALS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <div className="field wide food-combo">
          <label htmlFor="food-search">Food name</label>
          <input
            id="food-search"
            value={query}
            placeholder="Try 2 eggs, 150g chicken breast, 1/2 cup rice"
            onChange={(e) => {
              setQuery(e.target.value);
              setErr("");
            }}
          />
          <div className="food-stats">
            <div className="stat-tile">
              <span className="stat-tile-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3s6 6.2 6 10a6 6 0 0 1-12 0c0-3.8 6-10 6-10z" />
                </svg>
              </span>
              <p className="stat-tile-label">Calories</p>
              <p className="stat-tile-value">{calculating && !live ? "…" : live ? live.calories : "—"} <span className="food-unit">kcal</span></p>
            </div>
            <div className="stat-tile">
              <span className="stat-tile-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M8 4v16" />
                  <path d="M16 4v16" />
                  <path d="M4 9h16" />
                  <path d="M4 15h16" />
                </svg>
              </span>
              <p className="stat-tile-label">Protein</p>
              <p className="stat-tile-value">{calculating && !live ? "…" : live ? live.proteinG : "—"} <span className="food-unit">g</span></p>
            </div>
          </div>
          {caption ? <p className="food-estimate">{caption}</p> : null}
        </div>
        </div>
        <button className="btn" type="button" onClick={save}>Save meal</button>
        <p className="muted food-total">
          {fmt(`${loggedOn}T00:00:00.000Z`, "MMMM d")}: {dayKcal} kcal, {dayProtein} g protein
          {daySkipped ? " Meals without a verified food are not in this total." : ""}
        </p>
      </SectionCard>
      <SectionCard title="Log">
        {!ready ? <SkeletonList rows={3} /> : err && rows.length === 0 ? null : groups.length === 0 ? (
          <EmptyState title="No meals yet" description="Add breakfast, lunch, dinner, or a snack." />
        ) : (
          <div className="data-scroll">
          {groups.map(([day, items]) => (
          <div key={day} style={{ marginBottom: 16 }}>
            <strong>{fmt(`${day}T00:00:00.000Z`, "MMMM d, yyyy")}</strong>
            <div className="list-stack">
              {items.map((item) => (
                <div className="list-row" key={item.id}>
                  <div>
                    <div className="session-head">
                      <strong style={{ textTransform: "capitalize" }}>{item.meal}</strong>
                      <span>{item.name}</span>
                      {item.estimateSource === "estimate" ? <span className="chip warn">Estimate</span> : null}
                    </div>
                    <div className="muted">
                      {item.grams != null ? `${item.grams} g · ` : ""}
                      {item.calories != null ? `${item.calories} kcal` : "not calculated"}
                      {" · "}
                      {item.proteinG != null ? `${item.proteinG} g protein` : "not calculated"}
                    </div>
                  </div>
                  <button
                    className="btn danger"
                    onClick={() => confirmAction({
                      title: "Delete meal",
                      message: "Are you sure you want to delete this meal?",
                      confirmLabel: "Delete",
                      tone: "danger",
                      success: "Meal deleted",
                      run: async () => {
                        await api(`/member/food/${item.id}`, { method: "DELETE" });
                        await load();
                      },
                    })}
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
          ))}
          </div>
        )}
      </SectionCard>
      </div>
    </div>
  );
}
