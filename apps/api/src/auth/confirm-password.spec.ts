import { BadRequestException } from "@nestjs/common";
import bcrypt from "bcryptjs";
import { beforeAll, describe, expect, it } from "vitest";
import { confirmPassword } from "./confirm-password";
import type { PrismaService } from "../prisma";

function accounts(hash: string | null) {
  return {
    loginAccount: {
      findUnique: async () => (hash ? { passwordHash: hash } : null),
    },
  } as unknown as PrismaService;
}

describe("confirmPassword", () => {
  let hash = "";

  beforeAll(async () => {
    hash = await bcrypt.hash("secret", 10);
  });

  it("rejects a missing password before reading the account", async () => {
    await expect(confirmPassword(accounts(hash), "a@b.test", "  ")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a wrong password", async () => {
    await expect(confirmPassword(accounts(hash), "a@b.test", "nope")).rejects.toThrow(/incorrect/i);
  });

  it("accepts the current password", async () => {
    await expect(confirmPassword(accounts(hash), "a@b.test", "secret")).resolves.toBeUndefined();
  });

  it("rejects an unknown account", async () => {
    await expect(confirmPassword(accounts(null), "missing@b.test", "secret")).rejects.toThrow(/incorrect/i);
  });
});
