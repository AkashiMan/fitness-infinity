import { api } from "./api";

const SANDBOX_HOSTS = ["payments-web-sandbox.paymaya.com", "payments-web-sandbox.maya.ph"];
const inflight = new Map<string, Promise<void>>();

export function startMembershipCheckout(planId: string) {
  const existing = inflight.get(planId);
  if (existing) return existing;
  const job = openCheckout(planId).finally(() => inflight.delete(planId));
  inflight.set(planId, job);
  return job;
}

async function openCheckout(planId: string) {
  const result = await api<{ redirectUrl: string }>("/member/memberships/maya", {
    method: "POST",
    body: JSON.stringify({ planId }),
  });
  const page = new URL(result.redirectUrl);
  if (page.protocol !== "https:" || !SANDBOX_HOSTS.includes(page.hostname)) {
    throw new Error("Maya sandbox did not return a hosted payment page");
  }
  window.location.assign(page.toString());
}
