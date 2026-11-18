import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { assertCertificateFile, assertCertificateRoom, publicCertificates } from "./certificates.rules";

function bytes(source: string | number[]) {
  return Buffer.from(typeof source === "string" ? source : source);
}

describe("certificate files", () => {
  it("accepts jpg, png, webp, and pdf bytes", () => {
    expect(assertCertificateFile(bytes([0xff, 0xd8, 0xff, 0x00])).ext).toBe(".jpg");
    expect(assertCertificateFile(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).ext).toBe(".png");
    const webp = Buffer.alloc(12);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBP", 8, "ascii");
    expect(assertCertificateFile(webp).ext).toBe(".webp");
    expect(assertCertificateFile(bytes("%PDF-1.7")).ext).toBe(".pdf");
  });

  it("rejects the wrong type and files over 5 MB", () => {
    expect(() => assertCertificateFile(bytes("GIF89a"))).toThrow(BadRequestException);
    expect(() => assertCertificateFile(bytes("MZ"))).toThrow(/JPG, PNG, WebP, or PDF/);
    const huge = Buffer.alloc(5 * 1024 * 1024 + 1, 0xff);
    huge[0] = 0xff;
    huge[1] = 0xd8;
    huge[2] = 0xff;
    expect(() => assertCertificateFile(huge)).toThrow(/5 MB/);
  });

  it("stops at 10 certificates", () => {
    expect(() => assertCertificateRoom(9)).not.toThrow();
    expect(() => assertCertificateRoom(10)).toThrow(/10 certificates/);
  });
});

describe("public certificates", () => {
  const issuedOn = new Date("2024-06-01T00:00:00.000Z");

  it("returns only verified certificates that are marked show on website", () => {
    const rows = publicCertificates([
      { title: "CPR", issuer: "Red Cross", issuedOn, status: "verified", showOnWebsite: true },
      { title: "Hidden", issuer: "Gym", issuedOn, status: "verified", showOnWebsite: false },
      { title: "<b>Pending</b>", issuer: "Gym", issuedOn, status: "pending", showOnWebsite: true },
      { title: "Rejected", issuer: "Gym", issuedOn, status: "rejected", showOnWebsite: true },
    ]);
    expect(rows).toEqual([{ title: "CPR", issuer: "Red Cross", year: 2024 }]);
    expect(JSON.stringify(rows)).not.toMatch(/email|file|id|storage/i);
  });

  it("strips markup from the public text", () => {
    const rows = publicCertificates([
      { title: "<script>CPR</script>", issuer: "Red <b>Cross</b>", issuedOn, status: "verified", showOnWebsite: true },
    ]);
    expect(rows[0]).toEqual({ title: "CPR", issuer: "Red Cross", year: 2024 });
  });
});
