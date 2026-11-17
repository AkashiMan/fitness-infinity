const FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
};

const UNITS = /^(g|gram|grams|kg|cup|cups|tbsp|tablespoon|tablespoons|tsp|teaspoon|teaspoons|piece|pieces|slice|slices|serving|servings|plate|plates|bowl|bowls)\b/i;

export type ParsedFood = {
  quantity: number;
  unit: string | null;
  name: string;
  error: string | null;
};

export function parseFoodQuery(input: string): ParsedFood {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text) return { quantity: 1, unit: null, name: "", error: null };

  let rest = text;
  let quantity = 1;
  let sawNumber = false;
  const unicode = rest.match(/^[½⅓⅔¼¾]/);
  const fraction = rest.match(/^(\d+)\s*\/\s*(\d+)/);
  const decimal = rest.match(/^(\d+(?:\.\d+)?)/);
  if (unicode) {
    quantity = FRACTIONS[unicode[0]];
    rest = rest.slice(unicode[0].length).trim();
    sawNumber = true;
  } else if (fraction) {
    const denominator = Number(fraction[2]);
    quantity = denominator === 0 ? Number.NaN : Number(fraction[1]) / denominator;
    rest = rest.slice(fraction[0].length).trim();
    sawNumber = true;
  } else if (decimal && (rest.length === decimal[0].length || /[\s/]/.test(rest[decimal[0].length] ?? "") || UNITS.test(rest.slice(decimal[0].length).trim()))) {
    quantity = Number(decimal[1]);
    rest = rest.slice(decimal[0].length).trim();
    sawNumber = true;
  }

  let unit: string | null = null;
  if (sawNumber) {
    const unitMatch = rest.match(UNITS);
    if (unitMatch) {
      unit = canonicalUnit(unitMatch[1]);
      rest = rest.slice(unitMatch[0].length).trim();
    }
  }

  const name = sawNumber ? rest : text;
  if (/\band\b/i.test(name)) {
    return { quantity, unit, name, error: "Add one food at a time" };
  }
  return { quantity: sawNumber ? quantity : 1, unit: sawNumber ? unit : null, name, error: null };
}

export function portionGrams(input: {
  quantity: number;
  unit: string | null;
  servingLabel: string;
  servingGrams: number;
}): number | null {
  const quantity = input.quantity;
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const unit = input.unit == null ? null : canonicalUnit(input.unit);
  if (unit === "g") return oneDecimal(quantity);
  if (unit === "kg") return oneDecimal(quantity * 1000);

  const countMatch = input.servingLabel.trim().match(/^(\d+(?:\.\d+)?)/);
  const labelCount = countMatch ? Number(countMatch[1]) : 1;
  if (!Number.isFinite(labelCount) || labelCount <= 0) return null;
  const oneServing = input.servingGrams / labelCount;
  if (unit == null || unit === "piece" || unit === "slice" || unit === "serving") {
    return oneDecimal(quantity * oneServing);
  }
  if (unit === "cup" || unit === "tbsp" || unit === "tsp") {
    if (/\bcups?\b/i.test(input.servingLabel)) {
      const cup = oneServing;
      const grams = unit === "cup" ? quantity * cup : unit === "tbsp" ? quantity * (cup / 16) : quantity * (cup / 48);
      return oneDecimal(grams);
    }
    if (unit === "cup") return oneDecimal(quantity * oneServing);
    return null;
  }
  return null;
}

export function stemFood(value: string) {
  const word = value.toLowerCase();
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function foldFoodWord(value: string) {
  const stemmed = stemFood(value);
  if (stemmed.length > 4 && stemmed.endsWith("ng")) return stemmed.slice(0, -2);
  return stemmed;
}

export function foodMatchScore(needle: string, name: string, aliases: string[]) {
  const query = needle.toLowerCase().trim();
  if (!query) return 100;
  const queryTokens = foodTokens(query);
  let best = 100;
  for (const target of [name, ...aliases]) {
    const folded = target.toLowerCase();
    const targetTokens = foodTokens(folded);
    if (folded === query || foldFoodWord(folded) === foldFoodWord(query) || sameTokens(queryTokens, targetTokens)) {
      best = Math.min(best, 0);
      continue;
    }
    if (queryTokens.length > 0 && queryTokens.every((token) => targetTokens.some((item) => item === token || (token.length >= 4 && (item.includes(token) || token.includes(item)))))) {
      best = Math.min(best, 1);
      continue;
    }
    if (query.length >= 4 && folded.includes(query)) best = Math.min(best, 2);
  }
  return best;
}

function foodTokens(value: string) {
  return value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(foldFoodWord);
}

function sameTokens(left: string[], right: string[]) {
  if (left.length === 0 || left.length !== right.length) return false;
  const pending = [...right];
  return left.every((token) => {
    const index = pending.indexOf(token);
    if (index < 0) return false;
    pending.splice(index, 1);
    return true;
  });
}

export function rankFoods<T extends { name: string; aliases: string[] }>(needle: string, rows: T[]) {
  return rows
    .map((row) => ({ row, score: foodMatchScore(needle, row.name, row.aliases) }))
    .filter((item) => item.score < 100)
    .sort((a, b) => a.score - b.score || a.row.name.localeCompare(b.row.name))
    .slice(0, 10)
    .map((item) => item.row);
}

function canonicalUnit(raw: string) {
  const value = raw.toLowerCase();
  if (value === "gram" || value === "grams") return "g";
  if (value === "cups") return "cup";
  if (value === "tablespoon" || value === "tablespoons") return "tbsp";
  if (value === "teaspoon" || value === "teaspoons") return "tsp";
  if (value === "pieces") return "piece";
  if (value === "slices") return "slice";
  if (value === "servings" || value === "plate" || value === "plates" || value === "bowl" || value === "bowls") return "serving";
  return value;
}

function oneDecimal(value: number) {
  return Math.round(value * 10) / 10;
}
