import { estimateFood } from "./food.estimate";
import { foodMatchScore, parseFoodQuery, portionGrams, rankFoods } from "./food.portion";

export const COULD_NOT_ESTIMATE = "Couldn't estimate that food.";

export type CatalogNutrition = {
  id: string;
  name: string;
  aliases: string[];
  servingLabel: string;
  servingGrams: number;
  kcalPer100g: number | null;
  proteinPer100g: number | null;
};

export type TypedEstimate = {
  name: string;
  foodId: string | null;
  calories: number;
  proteinG: number;
  grams: number;
  confidence: "high" | "medium" | "low";
  caption: string;
};

export function validateModelEstimate(value: unknown) {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row);
  if (keys.length !== 3 || keys.some((key) => key !== "calories" && key !== "proteinG" && key !== "grams")) return null;
  const { calories, proteinG, grams } = row;
  if (typeof calories !== "number" || typeof proteinG !== "number" || typeof grams !== "number") return null;
  if (!Number.isFinite(calories) || !Number.isFinite(proteinG) || !Number.isFinite(grams)) return null;
  if (calories < 0 || calories > 5000 || proteinG < 0 || proteinG > 300 || grams < 1 || grams > 2000) return null;
  return {
    calories: Math.round(calories),
    proteinG: Math.round(proteinG * 10) / 10,
    grams: Math.round(grams * 10) / 10,
  };
}

export function estimateFromCatalog(text: string, foods: CatalogNutrition[]): TypedEstimate | { error: string } | null {
  const parsed = parseFoodQuery(text);
  if (parsed.error) return { error: parsed.error };
  if (!parsed.name) return null;
  const [food] = rankFoods(parsed.name, foods);
  if (!food) return null;
  const score = foodMatchScore(parsed.name, food.name, food.aliases);
  if (score > 2 || food.kcalPer100g == null || food.proteinPer100g == null) return null;
  const grams = portionGrams({
    quantity: parsed.quantity,
    unit: parsed.unit,
    servingLabel: food.servingLabel,
    servingGrams: food.servingGrams,
  });
  if (grams == null || grams < 1 || grams > 2000) return { error: "Amount must be from 1 to 2000 grams." };
  const estimate = estimateFood({
    kcalPer100g: food.kcalPer100g,
    proteinPer100g: food.proteinPer100g,
    grams,
  });
  if (estimate.calories == null || estimate.proteinG == null) return null;
  if (estimate.calories > 5000) return { error: "That portion is over 5000 kcal. Use a smaller amount." };
  const confidence = score === 0 ? "high" : "medium";
  return {
    name: food.name,
    foodId: food.id,
    calories: estimate.calories,
    proteinG: estimate.proteinG,
    grams,
    confidence,
    caption: estimateCaption(parsed.quantity, food.name, grams, confidence),
  };
}

export function estimateFromModel(text: string, payload: unknown): TypedEstimate | null {
  const parsed = parseFoodQuery(text);
  if (parsed.error) return null;
  const valid = validateModelEstimate(payload);
  if (!valid) return null;
  const name = parsed.name || text.trim();
  return {
    name,
    foodId: null,
    calories: valid.calories,
    proteinG: valid.proteinG,
    grams: valid.grams,
    confidence: "low",
    caption: estimateCaption(parsed.quantity, name, valid.grams, "low"),
  };
}

export function estimateCaption(quantity: number, name: string, grams: number, confidence: "high" | "medium" | "low") {
  const shown = Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 10) / 10);
  return `Estimate for ${shown} x ${name} (about ${grams} g) - ${confidence} confidence`;
}

const recentEstimates = new Map<string, number[]>();

export function allowFoodEstimate(userId: string, now = Date.now()) {
  const recent = (recentEstimates.get(userId) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 20) {
    recentEstimates.set(userId, recent);
    return false;
  }
  recent.push(now);
  recentEstimates.set(userId, recent);
  return true;
}

export async function requestModelEstimate(text: string, apiKey: string) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 180,
      messages: [{
        role: "user",
        content: `Reply with JSON only, no markdown. Estimate a typical home portion for this food text. Use exactly these keys: calories, proteinG, grams. calories is 0 to 5000, proteinG is 0 to 300, grams is 1 to 2000. This is an estimate, not medical advice. Text: ${text}`,
      }],
    }),
  });
  if (!response.ok) return null;
  const body = await response.json() as { content?: { type?: string; text?: string }[] };
  const raw = body.content?.find((part) => part.type === "text")?.text ?? "";
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}
