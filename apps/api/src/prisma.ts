import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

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

function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=1`;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const url = databaseUrl();
    super(url ? { datasources: { db: { url } } } : undefined);
  }

  async onModuleInit() {
    await this.$connect();
  }
}
