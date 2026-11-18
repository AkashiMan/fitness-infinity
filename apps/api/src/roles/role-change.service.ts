import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma";

const ASSIGNABLE: Role[] = ["member", "trainer", "admin"];

export type UpcomingAppointment = {
  memberName: string;
  startsAt: string;
};

@Injectable()
export class RoleChangeService {
  constructor(private readonly prisma: PrismaService) {}

  async change(actor: AuthUser, userId: string, role: Role) {
    if (actor.role !== "super_admin") {
      throw new ForbiddenException("You cannot access this workspace");
    }
    if (!ASSIGNABLE.includes(role)) {
      throw new BadRequestException("Choose member, trainer, or admin.");
    }
    if (actor.id === userId) {
      throw new BadRequestException("You can't change your own role.");
    }

    return this.prisma.$transaction(async (tx) => {
      const target = await tx.profile.findUnique({
        where: { id: userId },
        include: { trainer: { select: { id: true } } },
      });
      if (!target) throw new NotFoundException("That account was not found.");
      if (target.role === role) {
        throw new BadRequestException("That account already has this role.");
      }
      if (target.role === "super_admin") {
        const supers = await tx.profile.count({ where: { role: "super_admin" } });
        if (supers <= 1) {
          throw new BadRequestException("The last super admin can't be changed.");
        }
        throw new BadRequestException("You can't change another super admin's role.");
      }
      if (target.role === "trainer" && role !== "trainer" && target.trainer) {
        const upcoming = await tx.appointment.findMany({
          where: {
            trainerId: target.trainer.id,
            status: { in: ["paid", "approved"] },
            startsAt: { gte: new Date() },
          },
          orderBy: { startsAt: "asc" },
          select: { startsAt: true, member: { select: { fullName: true } } },
        });
        if (upcoming.length) {
          const appointments: UpcomingAppointment[] = upcoming.map((row) => ({
            memberName: row.member.fullName?.trim() || "Member",
            startsAt: row.startsAt.toISOString(),
          }));
          throw new BadRequestException({
            message: "This trainer still has upcoming appointments. Change the role after those sessions.",
            appointments,
          });
        }
      }

      // The database trigger ensure_trainer_profile() creates the trainers
      // row when the role becomes trainer. Nothing else is deleted.
      const updated = await tx.profile.update({
        where: { id: userId },
        data: { role },
        select: { id: true, email: true, fullName: true, role: true },
      });
      await tx.roleChange.create({
        data: {
          userId,
          oldRole: target.role,
          newRole: role,
          changedById: actor.id,
        },
      });
      return updated;
    });
  }

  async list() {
    const [people, changes] = await Promise.all([
      this.prisma.profile.findMany({
        orderBy: [{ fullName: "asc" }, { email: "asc" }],
        select: { id: true, email: true, fullName: true, role: true },
      }),
      this.prisma.roleChange.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          oldRole: true,
          newRole: true,
          createdAt: true,
          user: { select: { fullName: true, email: true } },
          changedBy: { select: { fullName: true, email: true } },
        },
      }),
    ]);
    return {
      people,
      changes: changes.map((row) => ({
        id: row.id,
        oldRole: row.oldRole,
        newRole: row.newRole,
        createdAt: row.createdAt,
        userName: row.user.fullName?.trim() || row.user.email,
        changedByName: row.changedBy?.fullName?.trim() || row.changedBy?.email || "Someone",
      })),
    };
  }
}
