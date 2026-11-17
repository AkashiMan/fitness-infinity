import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaPg } from "./generated/pg-adapter.js";
import { PrismaClient } from "@prisma/client";
import "./compiler-files.js";

export type BlockedSlotRecord = {
  id: string;
  trainerId: string;
  startsAt: Date;
  createdAt: Date;
};

type BlockedSlotDelegate = {
  findMany(args?: {
    where?: { trainerId?: string; startsAt?: { gte?: Date; lt?: Date } };
    orderBy?: { startsAt?: "asc" | "desc" };
  }): Promise<BlockedSlotRecord[]>;
  findFirst(args?: { where?: { trainerId?: string; startsAt?: Date } }): Promise<BlockedSlotRecord | null>;
  upsert(args: {
    where: { trainerId_startsAt: { trainerId: string; startsAt: Date } };
    update: object;
    create: { trainerId: string; startsAt: Date };
  }): Promise<BlockedSlotRecord>;
  deleteMany(args?: {
    where?: { id?: string; trainerId?: string; startsAt?: { gte?: Date; lt?: Date } };
  }): Promise<{ count: number }>;
};

export function blockedSlots(client: object): BlockedSlotDelegate {
  return (client as unknown as { trainerBlockedSlot: BlockedSlotDelegate }).trainerBlockedSlot;
}

export type WeeklyHourRecord = {
  id: string;
  trainerId: string;
  weekday: number;
  enabled: boolean;
  startTime: string;
  endTime: string;
};

type WeeklyHourDelegate = {
  findMany(args?: {
    where?: { trainerId?: string };
    orderBy?: { weekday?: "asc" | "desc" };
  }): Promise<WeeklyHourRecord[]>;
  deleteMany(args?: { where?: { trainerId?: string } }): Promise<{ count: number }>;
  createMany(args: {
    data: { trainerId: string; weekday: number; enabled: boolean; startTime: string; endTime: string }[];
  }): Promise<{ count: number }>;
};

export function weeklyHours(client: object): WeeklyHourDelegate {
  return (client as unknown as { trainerWeeklyHour: WeeklyHourDelegate }).trainerWeeklyHour;
}

export type CatalogFood = {
  id: string;
  name: string;
  aliases: string[];
  defaultServingLabel: string;
  defaultServingGrams: { toString(): string };
  kcalPer100g: { toString(): string } | null;
  proteinGPer100g: { toString(): string } | null;
};

type CatalogFoodDelegate = {
  findMany(args: { where: { isActive: boolean }; orderBy: { name: "asc" | "desc" } }): Promise<CatalogFood[]>;
  findFirst(args: { where: { id: string; isActive: boolean } }): Promise<CatalogFood | null>;
};

export function catalogFoods(client: object): CatalogFoodDelegate {
  return (client as unknown as { food: CatalogFoodDelegate }).food;
}

export type MemberFoodLog = {
  id: string;
  memberId: string;
  foodId: string | null;
  loggedOn: Date;
  meal: string;
  name: string;
  notes: string | null;
  grams: { toString(): string } | null;
  calories: number | null;
  proteinG: { toString(): string } | null;
  confidence: string | null;
  estimateSource: string | null;
  createdAt: Date;
};

type MemberFoodLogDelegate = {
  findMany(args: {
    where: { memberId: string };
    orderBy: { loggedOn?: "asc" | "desc"; createdAt?: "asc" | "desc" }[];
  }): Promise<MemberFoodLog[]>;
  create(args: {
    data: {
      memberId: string;
      loggedOn: Date;
      meal: "breakfast" | "lunch" | "dinner" | "snack";
      name: string;
      foodId?: string | null;
      grams?: number | null;
      calories?: number | null;
      proteinG?: number | null;
      notes?: string | null;
      confidence?: string | null;
      estimateSource?: string | null;
    };
  }): Promise<MemberFoodLog>;
};

export function memberFoodLogs(client: object): MemberFoodLogDelegate {
  return (client as unknown as { foodLog: MemberFoodLogDelegate }).foodLog;
}

function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const connectionString = databaseUrl();
    super({
      adapter: new PrismaPg({
        connectionString,
        max: 1,
        ssl: connectionString.includes("supabase.com") ? { rejectUnauthorized: false } : undefined,
      }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
