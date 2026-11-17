import { PrismaService } from "../prisma";

export type MayaLabel = {
  status: string;
  requestReference: string;
  applied: boolean;
};

export async function mayaLabels(prisma: PrismaService, kind: "membership" | "payment", ids: string[]) {
  const labels = new Map<string, MayaLabel>();
  if (!ids.length) return labels;
  const rows = await prisma.mayaCheckout.findMany({
    where: kind === "membership" ? { membershipId: { in: ids } } : { paymentId: { in: ids } },
    orderBy: { createdAt: "desc" },
    select: {
      membershipId: true,
      paymentId: true,
      status: true,
      requestReference: true,
      applied: true,
    },
  });
  for (const row of rows) {
    const id = kind === "membership" ? row.membershipId : row.paymentId;
    if (!id || labels.has(id)) continue;
    labels.set(id, { status: row.status, requestReference: row.requestReference, applied: row.applied });
  }
  return labels;
}
