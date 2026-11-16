export function estimateFood(input: {
  kcalPer100g: number | null;
  proteinPer100g: number | null;
  grams: number;
}) {
  if (input.kcalPer100g == null || input.proteinPer100g == null) {
    return { calories: null, proteinG: null };
  }
  const calories = Math.round((input.kcalPer100g * input.grams) / 100);
  const proteinG = Math.round((input.proteinPer100g * input.grams) / 10) / 10;
  return { calories, proteinG };
}
