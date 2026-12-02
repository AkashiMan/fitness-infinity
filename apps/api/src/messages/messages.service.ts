import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma";

const personSelect = { id: true, fullName: true, email: true, role: true, isActive: true } as const;

function display(row: { fullName: string | null; email: string }) {
  return row.fullName?.trim() || row.email;
}

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async people(user: AuthUser) {
    this.assertParticipant(user);
    const rows = await this.allowed(user);
    return rows.map((row) => ({ id: row.id, name: display(row), role: row.role }));
  }

  async threads(user: AuthUser) {
    this.assertParticipant(user);
    const allowedIds = new Set((await this.allowed(user)).map((row) => row.id));
    const rows = await this.prisma.message.findMany({
      where: { OR: [{ senderId: user.id }, { recipientId: user.id }] },
      orderBy: { createdAt: "desc" },
      take: 400,
      include: {
        sender: { select: personSelect },
        recipient: { select: personSelect },
      },
    });
    const threads = new Map<string, { id: string; name: string; role: Role; lastBody: string; lastAt: string; unread: number }>();
    for (const row of rows) {
      const other = row.senderId === user.id ? row.recipient : row.sender;
      if (!allowedIds.has(other.id)) continue;
      const current = threads.get(other.id);
      if (!current) {
        threads.set(other.id, {
          id: other.id,
          name: display(other),
          role: other.role,
          lastBody: row.body,
          lastAt: row.createdAt.toISOString(),
          unread: row.recipientId === user.id && !row.readAt ? 1 : 0,
        });
      } else if (row.recipientId === user.id && !row.readAt) {
        current.unread += 1;
      }
    }
    return [...threads.values()];
  }

  async thread(user: AuthUser, otherId: string) {
    this.assertParticipant(user);
    const person = await this.assertCanMessage(user, otherId);
    await this.prisma.message.updateMany({
      where: { senderId: otherId, recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    const rows = await this.prisma.message.findMany({
      where: {
        OR: [
          { senderId: user.id, recipientId: otherId },
          { senderId: otherId, recipientId: user.id },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return {
      person: { id: person.id, name: display(person), role: person.role },
      messages: rows.map((row) => ({
        id: row.id,
        body: row.body,
        mine: row.senderId === user.id,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async send(user: AuthUser, otherId: string, body: string) {
    this.assertParticipant(user);
    const text = body.trim();
    if (!text || text.length > 1000) throw new BadRequestException("Write a message of 1 to 1000 characters.");
    await this.assertCanMessage(user, otherId);
    const row = await this.prisma.message.create({
      data: { senderId: user.id, recipientId: otherId, body: text },
    });
    return { id: row.id, body: row.body, mine: true, createdAt: row.createdAt.toISOString() };
  }

  private assertParticipant(user: AuthUser) {
    if (user.role !== "member" && user.role !== "trainer") {
      throw new ForbiddenException("You cannot access these messages.");
    }
  }

  private async allowed(user: AuthUser) {
    if (user.role === "member") {
      const me = await this.prisma.profile.findUnique({
        where: { id: user.id },
        select: { chosenTrainer: { select: { profile: { select: personSelect } } } },
      });
      const trainer = me?.chosenTrainer?.profile;
      return trainer?.isActive ? [trainer] : [];
    }
    if (user.role === "trainer") {
      const trainer = await this.prisma.trainer.findUnique({ where: { profileId: user.id }, select: { id: true } });
      if (!trainer) return [];
      return this.prisma.profile.findMany({
        where: { role: "member", isActive: true, chosenTrainerId: trainer.id },
        select: personSelect,
        orderBy: { fullName: "asc" },
      });
    }
    return [];
  }

  private async assertCanMessage(user: AuthUser, otherId: string) {
    if (user.id === otherId) throw new BadRequestException("You cannot message your own account.");
    const allowed = await this.allowed(user);
    const person = allowed.find((row) => row.id === otherId);
    if (!person) throw new ForbiddenException("You cannot message that account.");
    const live = await this.prisma.profile.findUnique({ where: { id: otherId }, select: personSelect });
    if (!live || !live.isActive) throw new NotFoundException("That account was not found");
    return live;
  }
}
