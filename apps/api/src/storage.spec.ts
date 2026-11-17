import { describe, expect, it } from "vitest";
import { profileImagePath } from "./storage";

describe("profile image paths", () => {
  it("keeps member and trainer photos in separate folders", () => {
    const id = "89eb6137-82a5-4f38-a579-1cdbe60093bb";
    expect(profileImagePath("member", id, ".jpg")).toBe(`member/${id}.jpg`);
    expect(profileImagePath("trainer", id, ".png")).toBe(`trainer/${id}.png`);
  });
});
