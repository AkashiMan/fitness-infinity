import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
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

export function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
    } catch {
      return [];
    }
  }
  return [];
}

export function catalogFoods(client: object): CatalogFoodDelegate {
  const foods = (client as unknown as { food: CatalogFoodDelegate }).food;
  return {
    findMany: async (args) => (await foods.findMany(args)).map((row) => ({ ...row, aliases: textList(row.aliases) })),
    findFirst: async (args) => {
      const row = await foods.findFirst(args);
      return row ? { ...row, aliases: textList(row.aliases) } : null;
    },
  };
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

function mysqlUrlFromEnv() {
  const explicit = process.env.MYSQL_DATABASE_URL?.trim() || "";
  if (explicit) return { url: explicit, source: "MYSQL_DATABASE_URL" };
  const host = process.env.DB_HOST?.trim() || "";
  const user = process.env.DB_USER?.trim() || "";
  const database = process.env.DB_NAME?.trim() || "";
  const port = process.env.DB_PORT?.trim() || "3306";
  const password = process.env.DB_PASSWORD ?? "";
  if (!host || !user || !database) return { url: "", source: "missing" };
  const url = `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
  return { url, source: "DB_HOST" };
}

export function databaseSettings() {
  const { url, source } = mysqlUrlFromEnv();
  let host: string | null = null;
  let port: number | null = null;
  if (url) {
    try {
      const parsed = new URL(url);
      const parsedPort = Number(parsed.port || 3306);
      if (parsed.hostname && parsedPort) {
        host = parsed.hostname;
        port = parsedPort;
      }
    } catch {
      host = null;
      port = null;
    }
  }
  return { url, source, host, port };
}

function databaseUrl() {
  const { url } = databaseSettings();
  if (!url) throw new Error("MYSQL_DATABASE_URL is not set");
  return url;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    super({
      adapter: new PrismaMariaDb(databaseUrl()),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
