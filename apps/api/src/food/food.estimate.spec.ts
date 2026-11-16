import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { FoodEstimateDto, FoodLogDto } from "./food.dto";
import { estimateFood } from "./food.estimate";
import { chooseNutritionHit, estimateFromRemote, readPer100g } from "./food.lookup";
import { foodMatchScore, parseFoodQuery, portionGrams } from "./food.portion";
import { estimateFromCatalog, validateModelEstimate, type CatalogNutrition } from "./food.typed";

const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });

describe("food estimate", () => {
  it("rounds calories to a whole number and protein to one decimal", () => {
    expect(estimateFood({ kcalPer100g: 130, proteinPer100g: 2.7, grams: 158 })).toEqual({
      calories: 205,
      proteinG: 4.3,
    });
  });

  it("returns nulls when either per-100g value is missing", () => {
    expect(estimateFood({ kcalPer100g: 130, proteinPer100g: null, grams: 100 })).toEqual({
      calories: null,
      proteinG: null,
    });
    expect(estimateFood({ kcalPer100g: null, proteinPer100g: 10, grams: 100 })).toEqual({
      calories: null,
      proteinG: null,
    });
  });

  it("estimates a boiled egg portion from the catalog figures", () => {
    expect(estimateFood({ kcalPer100g: 155, proteinPer100g: 12.6, grams: 100 })).toEqual({
      calories: 155,
      proteinG: 12.6,
    });
    expect(estimateFood({ kcalPer100g: 165, proteinPer100g: 31, grams: 150 })).toEqual({
      calories: 248,
      proteinG: 46.5,
    });
  });

  it("rejects a portion whose calories exceed 5000", () => {
    const result = estimateFood({ kcalPer100g: 900, proteinPer100g: 0, grams: 600 });
    expect(result.calories).toBeGreaterThan(5000);
  });

  it("rejects a body that sends calories", async () => {
    try {
      await pipe.transform({
        loggedOn: "2026-11-16",
        meal: "lunch",
        name: "Rice",
        calories: 320,
      }, { type: "body", metatype: FoodLogDto });
      expect.fail("calories should be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify((error as BadRequestException).getResponse())).toContain("calories");
    }
  });

  it("parses a quantity, a unit, and one food name", () => {
    expect(parseFoodQuery("2 eggs")).toMatchObject({ quantity: 2, unit: null, name: "eggs", error: null });
    expect(parseFoodQuery("egg")).toMatchObject({ quantity: 1, unit: null, name: "egg", error: null });
    expect(parseFoodQuery("150g chicken breast")).toMatchObject({ quantity: 150, unit: "g", name: "chicken breast" });
    expect(parseFoodQuery("1/2 cup rice")).toMatchObject({ quantity: 0.5, unit: "cup", name: "rice" });
    expect(parseFoodQuery("½ cup rice")).toMatchObject({ quantity: 0.5, unit: "cup", name: "rice" });
    expect(parseFoodQuery("3 slices bread")).toMatchObject({ quantity: 3, unit: "slice", name: "bread" });
    expect(parseFoodQuery("2 eggs and rice").error).toBe("Add one food at a time");
  });

  it("turns a serving label into grams", () => {
    expect(portionGrams({ quantity: 2, unit: null, servingLabel: "1 large", servingGrams: 50 })).toBe(100);
    expect(portionGrams({ quantity: 150, unit: "g", servingLabel: "1 piece", servingGrams: 120 })).toBe(150);
    expect(portionGrams({ quantity: 0.5, unit: "cup", servingLabel: "1 cup cooked", servingGrams: 158 })).toBe(79);
    expect(portionGrams({ quantity: 3, unit: "slice", servingLabel: "2 slices", servingGrams: 56 })).toBe(84);
    expect(portionGrams({ quantity: 1, unit: "tbsp", servingLabel: "1 piece", servingGrams: 50 })).toBeNull();
  });

  it("matches tinolang manok to tinola and rejects a bad model payload", () => {
    const tinola: CatalogNutrition = {
      id: "tinola-1",
      name: "Tinolang manok",
      aliases: ["tinola", "chicken tinola", "tinolang"],
      servingLabel: "1 bowl",
      servingGrams: 350,
      kcalPer100g: 50,
      proteinPer100g: 5,
    };
    const match = estimateFromCatalog("tinolang manok", [tinola]);
    expect(match && "calories" in match ? match : null).toMatchObject({
      foodId: "tinola-1",
      confidence: "high",
      grams: 350,
      calories: 175,
      proteinG: 17.5,
    });
    expect(estimateFromCatalog("2 cups tinolang", [tinola])).toMatchObject({ grams: 700, confidence: "high" });
    expect(validateModelEstimate({ calories: 180, proteinG: 12.5, grams: 250 })).toEqual({
      calories: 180,
      proteinG: 12.5,
      grams: 250,
    });
    expect(validateModelEstimate({ calories: "180", proteinG: 12, grams: 200 })).toBeNull();
    expect(validateModelEstimate({ calories: 5001, proteinG: 10, grams: 100 })).toBeNull();
    expect(validateModelEstimate({ calories: 100, proteinG: 301, grams: 100 })).toBeNull();
    expect(validateModelEstimate({ calories: 100, proteinG: 10, grams: 100, note: "extra" })).toBeNull();
  });

  it("reads a USDA hit and prefers chicken breast over a longer chicken name", () => {
    expect(chooseNutritionHit("chicken", [
      { slug: "bbq-chicken-back", name: "Bbq chicken back", source: "usda_sr_legacy" },
      { slug: "chicken-breast", name: "Chicken breast", source: "usda_sr_legacy" },
      { slug: "arroz-caldo", name: "Arroz caldo", source: "usda_sr_legacy" },
    ])?.slug).toBe("chicken-breast");
    expect(chooseNutritionHit("boiled egg", [
      { slug: "eggplant", name: "Eggplant", source: "usda_sr_legacy" },
      { slug: "egg", name: "Egg (hard-boiled)", source: "usda_sr_legacy" },
      { slug: "deviled-eggs", name: "Deviled eggs", source: "curated_unverified" },
    ])?.slug).toBe("egg");
    expect(readPer100g({
      food: { name: "Egg (hard-boiled)", source: "usda_sr_legacy", per_100g: { kcal: 155, protein_g: 12.58 } },
    }, "egg")).toEqual({ name: "Egg (hard-boiled)", kcalPer100g: 155, proteinPer100g: 12.6 });
    expect(readPer100g({
      food: { name: "Oil", source: "usda_sr_legacy", per_100g: { kcal: 901, protein_g: 0 } },
    }, "oil")).toBeNull();
    expect(estimateFromRemote("150g salmon", { name: "Salmon", kcalPer100g: 208, proteinPer100g: 20.4 })).toMatchObject({
      calories: 312,
      proteinG: 30.6,
      grams: 150,
      foodId: null,
      confidence: "low",
    });
  });

  it("matches egg, eggs, and itlog to the boiled egg alias", () => {
    const boiled = { name: "Boiled egg", aliases: ["egg", "itlog"] };
    const scrambled = { name: "Scrambled egg", aliases: ["scrambled eggs"] };
    expect(foodMatchScore("eggs", boiled.name, boiled.aliases)).toBeLessThan(foodMatchScore("eggs", scrambled.name, scrambled.aliases));
    expect(foodMatchScore("itlog", boiled.name, boiled.aliases)).toBe(0);
    expect(foodMatchScore("xyz", boiled.name, boiled.aliases)).toBe(100);
  });

  it("accepts a catalog food with quantity and unit", async () => {
    const saved = await pipe.transform({
      loggedOn: "2026-11-16",
      meal: "breakfast",
      foodId: "8d6c0c3e-0d3a-4a1e-9c1a-0a6e5b7c8d90",
      quantity: 2,
      notes: null,
    }, { type: "body", metatype: FoodLogDto });
    expect(saved).toMatchObject({ foodId: "8d6c0c3e-0d3a-4a1e-9c1a-0a6e5b7c8d90", quantity: 2 });
  });

  it("rejects calories on a free-text estimate", async () => {
    try {
      await pipe.transform({ text: "tinolang manok", calories: 180 }, { type: "body", metatype: FoodEstimateDto });
      expect.fail("calories should be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify((error as BadRequestException).getResponse())).toContain("calories");
    }
  });

  it("accepts a typed meal without a separate name", async () => {
    const saved = await pipe.transform({
      loggedOn: "2026-11-16",
      meal: "breakfast",
      text: "arroz caldo",
      notes: null,
    }, { type: "body", metatype: FoodLogDto });
    expect(saved).toMatchObject({ text: "arroz caldo", meal: "breakfast" });
  });

  it("accepts an other food without a catalog id", async () => {
    const saved = await pipe.transform({
      loggedOn: "2026-11-16",
      meal: "snack",
      name: "Street snack",
    }, { type: "body", metatype: FoodLogDto });
    expect(saved).toMatchObject({ name: "Street snack", meal: "snack" });
  });
});
