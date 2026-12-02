import { ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { MessagesService } from "./messages.service";

const member = { id: "member-1", email: "ana@gym.test", role: "member" as const, fullName: "Ana" };
const trainerUser = { id: "trainer-profile", email: "ben@gym.test", role: "trainer" as const, fullName: "Ben" };
const admin = { id: "admin-1", email: "ada@gym.test", role: "admin" as const, fullName: "Ada" };
const superAdmin = { id: "super-1", email: "sam@gym.test", role: "super_admin" as const, fullName: "Sam" };
const trainerProfile = { id: "trainer-profile", fullName: "Ben", email: "ben@gym.test", role: "trainer" as const, isActive: true };
const memberProfile = { id: "member-1", fullName: "Ana", email: "ana@gym.test", role: "member" as const, isActive: true };

describe("message authorization", () => {
  it("lets a member message only their chosen trainer", async () => {
    const db = {
      profile: {
        findUnique: vi.fn()
          .mockResolvedValueOnce({ chosenTrainer: { profile: trainerProfile } })
          .mockResolvedValueOnce(trainerProfile),
        findMany: vi.fn(),
      },
      trainer: { findUnique: vi.fn() },
      message: { create: vi.fn().mockResolvedValue({ id: "m1", body: "Hello", createdAt: new Date("2026-12-02T00:00:00.000Z") }) },
    };
    const service = new MessagesService(db as never);
    const sent = await service.send(member, "trainer-profile", " Hello ");
    expect(sent.body).toBe("Hello");
    expect(sent.mine).toBe(true);
    expect(db.profile.findMany).not.toHaveBeenCalled();
    expect(db.message.create).toHaveBeenCalledWith({
      data: { senderId: "member-1", recipientId: "trainer-profile", body: "Hello" },
    });
  });

  it("refuses a member message to an admin", async () => {
    const db = {
      profile: { findUnique: vi.fn().mockResolvedValue({ chosenTrainer: { profile: trainerProfile } }) },
      trainer: { findUnique: vi.fn() },
      message: { create: vi.fn() },
    };
    const service = new MessagesService(db as never);
    await expect(service.send(member, "admin-1", "private")).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.message.create).not.toHaveBeenCalled();
  });

  it("lets a trainer message a member who chose them and refuses anyone else", async () => {
    const db = {
      trainer: { findUnique: vi.fn().mockResolvedValue({ id: "trainer-row" }) },
      profile: {
        findMany: vi.fn().mockResolvedValue([memberProfile]),
        findUnique: vi.fn().mockResolvedValue(memberProfile),
      },
      message: {
        create: vi.fn().mockResolvedValue({ id: "m2", body: "See you", createdAt: new Date("2026-12-02T00:00:00.000Z") }),
      },
    };
    const service = new MessagesService(db as never);
    await expect(service.send(trainerUser, "member-1", "See you")).resolves.toMatchObject({ body: "See you" });
    expect(db.profile.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: "member", isActive: true, chosenTrainerId: "trainer-row" },
    }));
    await expect(service.send(trainerUser, "member-2", "no")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("hides messages that are outside the member and trainer relationship", async () => {
    const db = {
      profile: { findUnique: vi.fn().mockResolvedValue({ chosenTrainer: { profile: trainerProfile } }) },
      trainer: { findUnique: vi.fn() },
      message: {
        findMany: vi.fn().mockResolvedValue([
          {
            senderId: "admin-1",
            recipientId: "member-1",
            body: "admin secret",
            createdAt: new Date("2026-12-02T02:00:00.000Z"),
            readAt: null,
            sender: { id: "admin-1", fullName: "Ada", email: "ada@gym.test", role: "admin", isActive: true },
            recipient: memberProfile,
          },
          {
            senderId: "trainer-profile",
            recipientId: "member-1",
            body: "session time",
            createdAt: new Date("2026-12-02T01:00:00.000Z"),
            readAt: null,
            sender: trainerProfile,
            recipient: memberProfile,
          },
        ]),
      },
    };
    const service = new MessagesService(db as never);
    const threads = await service.threads(member);
    expect(threads.map((row) => row.id)).toEqual(["trainer-profile"]);
    expect(JSON.stringify(threads)).not.toContain("admin secret");
  });

  it("refuses admin and super admin access to private messages", async () => {
    const service = new MessagesService({} as never);
    await expect(service.people(admin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.threads(admin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.thread(superAdmin, "member-1")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.send(superAdmin, "member-1", "hello")).rejects.toBeInstanceOf(ForbiddenException);
  });
});
