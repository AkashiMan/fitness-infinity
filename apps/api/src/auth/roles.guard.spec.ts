import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { RolesGuard } from "./roles.guard";

function context(role: string) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

describe("role gates", () => {
  it("lets a super admin open admin pages and keeps role changes to super admins", () => {
    const reflector = { getAllAndOverride: vi.fn() } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    reflector.getAllAndOverride = vi.fn(() => ["admin"]);
    expect(guard.canActivate(context("super_admin"))).toBe(true);
    expect(guard.canActivate(context("admin"))).toBe(true);
    reflector.getAllAndOverride = vi.fn(() => ["super_admin"]);
    expect(() => guard.canActivate(context("admin"))).toThrow(ForbiddenException);
  });

  it("gives a member or trainer 403 on report export", () => {
    const reflector = { getAllAndOverride: vi.fn(() => ["admin"]) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(context("member"))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context("trainer"))).toThrow(ForbiddenException);
    expect(guard.canActivate(context("admin"))).toBe(true);
    expect(guard.canActivate(context("super_admin"))).toBe(true);
  });
});
