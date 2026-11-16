import { estimateFood } from "./food.estimate";
import { foodMatchScore, parseFoodQuery, portionGrams } from "./food.portion";
import { estimateCaption, type TypedEstimate } from "./food.typed";

const SEARCH_URL = "https://tempolife.app/food-api.php";
const CACHE_MS = 6 * 60 * 60 * 1000;

export type RemoteNutrition = {
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
};

type SearchHit = {
  slug: string;
  name: string;
  source: string;
};

const cache = new Map<string, { at: number; value: RemoteNutrition | null }>();

export function chooseNutritionHit(query: string, hits: SearchHit[]) {
  const needle = query.toLowerCase().trim();
  const ranked = hits
    .filter((hit) => hit.source === "usda_sr_legacy" && hit.slug && hit.name)
    .map((hit) => ({ hit, score: foodMatchScore(query, hit.name, []) }))
    .filter((item) => item.score <= 1)
    .sort((a, b) => a.score - b.score
      || Number(!a.hit.name.toLowerCase().startsWith(needle)) - Number(!b.hit.name.toLowerCase().startsWith(needle))
      || extraWords(needle, a.hit.name) - extraWords(needle, b.hit.name)
      || a.hit.name.localeCompare(b.hit.name));
  return ranked[0]?.hit ?? null;
}

function extraWords(query: string, name: string) {
  const queryCount = query.split(/\s+/).filter(Boolean).length;
  const nameCount = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).length;
  return Math.max(0, nameCount - queryCount);
}

export function readPer100g(body: unknown, fallbackName: string): RemoteNutrition | null {
  if (body == null || typeof body !== "object") return null;
  const food = (body as { food?: unknown }).food;
  if (food == null || typeof food !== "object") return null;
  const row = food as { name?: unknown; source?: unknown; per_100g?: unknown };
  if (row.source !== "usda_sr_legacy") return null;
  const per = row.per_100g;
  if (per == null || typeof per !== "object") return null;
  const kcal = (per as { kcal?: unknown }).kcal;
  const protein = (per as { protein_g?: unknown }).protein_g;
  if (typeof kcal !== "number" || typeof protein !== "number") return null;
  if (!Number.isFinite(kcal) || !Number.isFinite(protein)) return null;
  if (kcal < 0 || kcal > 900 || protein < 0 || protein > 100) return null;
  const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : fallbackName;
  return {
    name,
    kcalPer100g: Math.round(kcal * 10) / 10,
    proteinPer100g: Math.round(protein * 10) / 10,
  };
}

export function estimateFromRemote(text: string, remote: RemoteNutrition): TypedEstimate | { error: string } | null {
  const parsed = parseFoodQuery(text);
  if (parsed.error) return { error: parsed.error };
  if (!parsed.name) return null;
  const grams = portionGrams({
    quantity: parsed.quantity,
    unit: parsed.unit,
    servingLabel: "1 serving",
    servingGrams: 100,
  });
  if (grams == null || grams < 1 || grams > 2000) return { error: "Amount must be from 1 to 2000 grams." };
  const estimate = estimateFood({
    kcalPer100g: remote.kcalPer100g,
    proteinPer100g: remote.proteinPer100g,
    grams,
  });
  if (estimate.calories == null || estimate.proteinG == null) return null;
  if (estimate.calories > 5000) return { error: "That portion is over 5000 kcal. Use a smaller amount." };
  return {
    name: remote.name,
    foodId: null,
    calories: estimate.calories,
    proteinG: estimate.proteinG,
    grams,
    confidence: "low",
    caption: estimateCaption(parsed.quantity, remote.name, grams, "low"),
  };
}

export async function lookupPer100g(query: string, fetchImpl: typeof fetch = fetch): Promise<RemoteNutrition | null> {
  const key = query.toLowerCase().trim();
  if (!key) return null;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < (cached.value ? CACHE_MS : 60_000)) return cached.value;
  const value = await fetchPer100g(key, fetchImpl);
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function fetchPer100g(query: string, fetchImpl: typeof fetch): Promise<RemoteNutrition | null> {
  try {
    const search = await fetchImpl(`${SEARCH_URL}?search=${encodeURIComponent(query)}`, {
      headers: { accept: "application/json", "user-agent": "FitnessInfinity/1.0 (member diet log)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!search.ok) return null;
    const body = await search.json() as { results?: SearchHit[] };
    const hit = chooseNutritionHit(query, body.results ?? []);
    if (!hit) return null;
    const detail = await fetchImpl(`${SEARCH_URL}?food=${encodeURIComponent(hit.slug)}`, {
      headers: { accept: "application/json", "user-agent": "FitnessInfinity/1.0 (member diet log)" },
      signal: AbortSignal.timeout(4000),
    });
    if (!detail.ok) return null;
    return readPer100g(await detail.json(), hit.name);
  } catch {
    return null;
  }
}
