import { createHash } from "crypto";
import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { PrismaService } from "../prisma";

export const REFERENCE_USED = "This reference number was already used.";
export const RECEIPT_USED = "This receipt was already submitted.";

type ProofClient = {
  $queryRaw: PrismaService["$queryRaw"];
  payment: {
    findFirst: (args: {
      where: Prisma.PaymentWhereInput;
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
  membership: {
    findFirst: (args: {
      where: Prisma.MembershipWhereInput;
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

async function lockGymSettings(tx: ProofClient) {
  await tx.$queryRaw`SELECT id FROM gym_settings WHERE id = 'default' FOR UPDATE`;
}

export function proofSha256(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function normalizeReference(value: string | undefined | null) {
  const trimmed = (value || "").trim();
  if (!trimmed) throw new BadRequestException("Transaction reference number is required");
  if (trimmed.length > 80) throw new BadRequestException("Transaction reference number is too long");
  return trimmed;
}

export async function assertFreshReference(
  tx: ProofClient,
  input: { reference: string; paymentId?: string; membershipId?: string },
) {
  await lockGymSettings(tx);
  const paymentWhere: Prisma.PaymentWhereInput = {
    reference: { equals: input.reference },
    ...(input.paymentId ? { id: { not: input.paymentId } } : {}),
  };
  const membershipWhere: Prisma.MembershipWhereInput = {
    reference: { equals: input.reference },
    ...(input.membershipId ? { id: { not: input.membershipId } } : {}),
  };
  const [paymentRef, membershipRef] = await Promise.all([
    tx.payment.findFirst({ where: paymentWhere, select: { id: true } }),
    tx.membership.findFirst({ where: membershipWhere, select: { id: true } }),
  ]);
  if (paymentRef || membershipRef) throw new BadRequestException(REFERENCE_USED);
}

export async function assertFreshPayment(
  tx: ProofClient,
  input: { reference: string; proofSha256: string; paymentId?: string; membershipId?: string },
) {
  await assertFreshReference(tx, input);
  await lockGymSettings(tx);
  const [paymentHash, membershipHash] = await Promise.all([
    tx.payment.findFirst({
      where: {
        proofSha256: input.proofSha256,
        ...(input.paymentId ? { id: { not: input.paymentId } } : {}),
      },
      select: { id: true },
    }),
    tx.membership.findFirst({
      where: {
        proofSha256: input.proofSha256,
        ...(input.membershipId ? { id: { not: input.membershipId } } : {}),
      },
      select: { id: true },
    }),
  ]);
  if (paymentHash || membershipHash) throw new BadRequestException(RECEIPT_USED);
}

export async function duplicateMarks(
  client: ProofClient,
  row: { reference?: string | null; proofSha256?: string | null; paymentId?: string; membershipId?: string },
) {
  const reference = row.reference?.trim();
  const hash = row.proofSha256 || "";
  if (!reference && !hash) return { duplicateReference: false, duplicateProof: false };
  const [paymentRef, membershipRef, paymentHash, membershipHash] = await Promise.all([
    reference
      ? client.payment.findFirst({
          where: {
            reference: { equals: reference },
            ...(row.paymentId ? { id: { not: row.paymentId } } : {}),
          },
          select: { id: true },
        })
      : null,
    reference
      ? client.membership.findFirst({
          where: {
            reference: { equals: reference },
            ...(row.membershipId ? { id: { not: row.membershipId } } : {}),
          },
          select: { id: true },
        })
      : null,
    hash
      ? client.payment.findFirst({
          where: {
            proofSha256: hash,
            ...(row.paymentId ? { id: { not: row.paymentId } } : {}),
          },
          select: { id: true },
        })
      : null,
    hash
      ? client.membership.findFirst({
          where: {
            proofSha256: hash,
            ...(row.membershipId ? { id: { not: row.membershipId } } : {}),
          },
          select: { id: true },
        })
      : null,
  ]);
  return {
    duplicateReference: Boolean(paymentRef || membershipRef),
    duplicateProof: Boolean(paymentHash || membershipHash),
  };
}
