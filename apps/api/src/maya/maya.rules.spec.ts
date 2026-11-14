import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { decideCheckout, isSandboxWebhookIp, pesosMatch, readNotice, readRemoteCheckout, sandboxPageUrl, toCentavos } from "./maya.rules";

const stored = {
  storedCheckoutId: "checkout-1",
  storedReference: "a".repeat(32),
  storedAmount: new Prisma.Decimal("1500.00"),
};

describe("Maya sandbox rules", () => {
  it("accepts only the sandbox webhook addresses", () => {
    expect(isSandboxWebhookIp("13.229.160.234")).toBe(true);
    expect(isSandboxWebhookIp("::ffff:3.1.199.75")).toBe(true);
    expect(isSandboxWebhookIp("18.138.50.235")).toBe(false);
    expect(isSandboxWebhookIp("127.0.0.1")).toBe(false);
  });

  it("matches peso amounts from decimals and Maya objects", () => {
    expect(toCentavos(new Prisma.Decimal("500"))).toBe(50000);
    expect(pesosMatch("1500.00", { value: 1500, currency: "PHP" })).toBe(true);
    expect(pesosMatch("1500.00", { value: "1500.01" })).toBe(false);
  });

  it("keeps the hosted page on the sandbox host", () => {
    expect(sandboxPageUrl("https://payments-web-sandbox.paymaya.com/v2/checkout?id=1")).toContain("payments-web-sandbox.paymaya.com");
    expect(sandboxPageUrl("https://payments-web-sandbox.maya.ph/v2/checkout?id=1")).toContain("payments-web-sandbox.maya.ph");
    expect(sandboxPageUrl("https://payments.maya.ph/v2/checkout?id=1")).toBeNull();
  });

  it("pays only when the confirmed checkout id and amount match", () => {
    const notice = readNotice({
      checkoutId: "checkout-1",
      requestReferenceNumber: stored.storedReference,
      status: "PAYMENT_SUCCESS",
      amount: "1500.00",
    });
    const remote = readRemoteCheckout({
      id: "checkout-1",
      requestReferenceNumber: stored.storedReference,
      paymentStatus: "PAYMENT_SUCCESS",
      totalAmount: { value: "1500.00", currency: "PHP" },
    });
    expect(decideCheckout({ ...stored, notice, remote })).toBe("pay");
    expect(decideCheckout({ ...stored, notice, remote: { ...remote, amount: "10.00" } })).toBe("ignore");
    expect(decideCheckout({ ...stored, notice, remote: { ...remote, checkoutId: "other" } })).toBe("ignore");
    expect(decideCheckout({ ...stored, notice, remote: null })).toBe("ignore");
  });

  it("records a failed sandbox payment without marking it paid", () => {
    const notice = readNotice({ checkoutId: "checkout-1", paymentStatus: "PAYMENT_FAILED", amount: "1500.00" });
    const remote = readRemoteCheckout({ id: "checkout-1", paymentStatus: "PAYMENT_FAILED", totalAmount: { value: 1500 } });
    expect(decideCheckout({ ...stored, notice, remote })).toBe("failed");
  });
});
