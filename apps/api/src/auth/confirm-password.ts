import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma";
import { passwordMatches } from "./passwords";

export async function confirmPassword(prisma: PrismaService, email: string, password: string | undefined) {
  const given = password?.trim() || "";
  if (!given) throw new BadRequestException("Enter your password to continue.");
  const account = await prisma.loginAccount.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!account) throw new BadRequestException("Password is incorrect.");
  const matches = await passwordMatches(given, account.passwordHash);
  if (!matches) throw new BadRequestException("Password is incorrect.");
}
