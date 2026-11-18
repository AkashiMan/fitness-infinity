import { BadRequestException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithPassword = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithPassword } }),
}));

import { confirmPassword } from "./confirm-password";

describe("confirmPassword", () => {
  beforeEach(() => {
    signInWithPassword.mockReset();
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "publishable";
  });

  it("rejects a missing password before contacting auth", async () => {
    await expect(confirmPassword("a@b.test", "  ")).rejects.toBeInstanceOf(BadRequestException);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("rejects a wrong password", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "Invalid login" } });
    await expect(confirmPassword("a@b.test", "nope")).rejects.toThrow(/incorrect/i);
  });

  it("accepts the current password", async () => {
    signInWithPassword.mockResolvedValue({ error: null });
    await confirmPassword("a@b.test", "secret");
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@b.test", password: "secret" });
  });
});
