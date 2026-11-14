import { useEffect, useMemo, useState } from "react";
import { api, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, useConfirm } from "../../components/ui";

const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;

type FoodRow = {
  id: string;
  loggedOn: string;
  meal: string;
  name: string;
  notes: string | null;
  calories: number | null;
};

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

export function MemberFood() {
  const [rows, setRows] = useState<FoodRow[]>(() => readCache<FoodRow[]>("/member/food") ?? []);
  const [loggedOn, setLoggedOn] = useState(todayKey);
  const [meal, setMeal] = useState<(typeof MEALS)[number]>("breakfast");
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [calories, setCalories] = useState("");
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(() => readCache<FoodRow[]>("/member/food") !== undefined);
  const confirmAction = useConfirm();

  function load() {
    return api<FoodRow[]>("/member/food").then(setRows);
  }

  useEffect(() => { load().then(() => setReady(true)).catch((e) => { setErr(e.message); setReady(true); }); }, []);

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

  return (
    <div className="page-shell">
      <PageHeader kicker="Nutrition" title="Diet Plan" description="This is your nutritional diet log. Your trainer can view it, including notes to the trainer, and only you can change it." />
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
        <label className="field"><span>Food name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">
          <span>Calories (kcal)</span>
          <input inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} />
        </label>
        <label className="field wide"><span>Notes to trainer</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </div>
        <button
          className="btn"
          onClick={async () => {
            setErr("");
            const parsed = calories === "" ? undefined : Number(calories);
            if (parsed !== undefined && (!Number.isInteger(parsed) || parsed < 10 || parsed > 5000)) {
              setErr("Calories (kcal) must be a whole number from 10 to 5000.");
              return;
            }
            try {
              await api("/member/food", {
                method: "POST",
                body: JSON.stringify({
                  loggedOn,
                  meal,
                  name,
                  notes: notes || undefined,
                  calories: parsed,
                }),
              });
              setName("");
              setNotes("");
              setCalories("");
              await load();
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Could not save this meal");
            }
          }}
        >
          Save meal
        </button>
      </SectionCard>
      <SectionCard title="Log">
        {!ready ? <SkeletonList rows={3} /> : groups.length === 0 ? (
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
                    </div>
                    {item.notes ? <div className="muted">Notes to trainer: {item.notes}</div> : null}
                    {item.calories != null ? <div className="muted">{item.calories} kcal</div> : null}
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
