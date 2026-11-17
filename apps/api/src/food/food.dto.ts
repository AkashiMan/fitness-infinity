import { Type } from "class-transformer";
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from "class-validator";

const UNITS = ["g", "kg", "cup", "tbsp", "tsp", "piece", "slice", "serving"] as const;
const PLAIN_TEXT = /^[\p{L}\p{N}\s.'’\/½⅓⅔¼¾-]+$/u;

export class FoodEstimateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  @Matches(PLAIN_TEXT)
  text!: string;
}

export class FoodLogDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) loggedOn!: string;

  @IsIn(["breakfast", "lunch", "dinner", "snack"]) meal!: "breakfast" | "lunch" | "dinner" | "snack";

  @IsOptional()
  @IsUUID()
  foodId?: string;

  @ValidateIf((row) => !row.foodId && !row.text)
  @IsString()
  @MinLength(1)
  name?: string;

  @ValidateIf((row) => Boolean(row.foodId))
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(2000)
  quantity?: number;

  @IsOptional()
  @IsIn(UNITS)
  unit?: string;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(PLAIN_TEXT)
  text?: string;
}
