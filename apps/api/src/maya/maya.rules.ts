export const SANDBOX_API = "https://pg-sandbox.paymaya.com";
const SANDBOX_PAGE_HOSTS = new Set([
  "payments-web-sandbox.paymaya.com",
  "payments-web-sandbox.maya.ph",
]);
const SANDBOX_WEBHOOK_IPS = new Set(["13.229.160.234", "3.1.199.75"]);

const SUCCESS = new Set(["PAYMENT_SUCCESS"]);
const FAILED = new Set(["PAYMENT_FAILED", "AUTH_FAILED", "FAILED"]);
const EXPIRED = new Set(["PAYMENT_EXPIRED", "EXPIRED"]);
const CANCELLED = new Set(["PAYMENT_CANCELLED", "PAYMENT_CANCELED", "CANCELLED", "CANCELED", "CHECKOUT_DROPOUT"]);

export type MayaOutcome = "success" | "failed" | "expired" | "cancelled" | "pending";

export type MayaNotice = {
  checkoutId: string | null;
  requestReference: string | null;
  amount: unknown;
  outcome: MayaOutcome;
};

export function mayaSandboxEnabled() {
  return process.env.MAYA_ENV === "sandbox"
    && Boolean(process.env.MAYA_PUBLIC_KEY?.trim())
    && Boolean(process.env.MAYA_SECRET_KEY?.trim());
}

export function normalizeIp(value: string) {
  let ip = value.trim().toLowerCase();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip;
}

export function isSandboxWebhookIp(value: string) {
  return SANDBOX_WEBHOOK_IPS.has(normalizeIp(value));
}

export function clientAddress(req: { app?: { get: (key: string) => unknown }; ip?: string; socket?: { remoteAddress?: string } }) {
  const trust = Boolean(req.app?.get("trust proxy"));
  const raw = trust ? (req.ip || req.socket?.remoteAddress || "") : (req.socket?.remoteAddress || "");
  return normalizeIp(raw);
}

export function toCentavos(value: unknown): number | null {
  if (value && typeof value === "object") {
    const record = value as { value?: unknown; amount?: unknown; toString?: () => string };
    if ("value" in record && record.value !== undefined) return toCentavos(record.value);
    if ("amount" in record && record.amount !== undefined) return toCentavos(record.amount);
    if (typeof record.toString === "function" && record.toString !== Object.prototype.toString) {
      const printed = record.toString();
      if (printed && printed !== "[object Object]") return toCentavos(printed);
    }
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return toCentavos(value.toFixed(2));
  }
  const text = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
}

export function pesosMatch(stored: unknown, incoming: unknown) {
  const left = toCentavos(stored);
  const right = toCentavos(incoming);
  return left !== null && right !== null && left === right;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function outcomeOf(value: unknown): MayaOutcome | null {
  const status = text(value)?.toUpperCase();
  if (!status) return null;
  if (SUCCESS.has(status)) return "success";
  if (FAILED.has(status)) return "failed";
  if (EXPIRED.has(status)) return "expired";
  if (CANCELLED.has(status)) return "cancelled";
  return null;
}

export function readRemoteCheckout(body: unknown): MayaNotice {
  const notice = readNotice(body);
  const record = body && typeof body === "object" ? body as Record<string, unknown> : {};
  return {
    checkoutId: notice.checkoutId || text(record.id),
    requestReference: notice.requestReference,
    amount: record.totalAmount ?? notice.amount,
    outcome: notice.outcome,
  };
}

export function readNotice(body: unknown): MayaNotice {
  const record = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const outcome = outcomeOf(record.paymentStatus)
    || outcomeOf(record.status)
    || (record.isPaid === true ? "success" : null)
    || "pending";
  return {
    checkoutId: text(record.checkoutId),
    requestReference: text(record.requestReferenceNumber) || text(record.requestReference),
    amount: record.amount ?? record.totalAmount ?? null,
    outcome,
  };
}

export function sandboxPageUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !SANDBOX_PAGE_HOSTS.has(url.hostname)) return null;
  return url.toString();
}

export function decideCheckout(input: {
  storedCheckoutId: string;
  storedReference: string;
  storedAmount: unknown;
  notice: MayaNotice;
  remote: MayaNotice | null;
}) {
  if (!input.remote) return "ignore" as const;
  if (input.remote.checkoutId !== input.storedCheckoutId) return "ignore" as const;
  if (input.remote.requestReference && input.remote.requestReference !== input.storedReference) return "ignore" as const;
  if (input.notice.checkoutId && input.notice.checkoutId !== input.storedCheckoutId) return "ignore" as const;
  if (input.notice.requestReference && input.notice.requestReference !== input.storedReference) return "ignore" as const;
  if (!pesosMatch(input.storedAmount, input.remote.amount)) return "ignore" as const;
  if (input.notice.amount !== null && input.notice.amount !== undefined && !pesosMatch(input.storedAmount, input.notice.amount)) {
    return "ignore" as const;
  }
  if (input.remote.outcome === "success") return "pay" as const;
  if (input.remote.outcome === "failed" || input.remote.outcome === "expired" || input.remote.outcome === "cancelled") {
    return input.remote.outcome;
  }
  return "ignore" as const;
}
