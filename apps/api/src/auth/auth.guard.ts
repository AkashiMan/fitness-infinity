import { createHash } from "crypto";
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Prisma, Role } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { PrismaService } from "../prisma";

const AUTH_TTL_MS = 30_000;

type CachedAuth = {
  id: string;
  email: string;
  role: Role;
  fullName: string | null;
  exp: number;
};

const verified = new Map<string, CachedAuth>();

function tokenKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function readVerified(token: string) {
  const key = tokenKey(token);
  const row = verified.get(key);
  if (!row) return null;
  if (row.exp <= Date.now()) {
    verified.delete(key);
    return null;
  }
  return row;
}

function remember(token: string, user: Omit<CachedAuth, "exp">) {
  const now = Date.now();
  verified.set(tokenKey(token), { ...user, exp: now + AUTH_TTL_MS });
  if (verified.size <= 200) return;
  for (const [key, row] of verified) {
    if (row.exp <= now) verified.delete(key);
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>("isPublic", [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const header = String(req.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) throw new UnauthorizedException("Missing access token");

    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) throw new UnauthorizedException("Server auth is not configured");

    const cached = readVerified(token);
    if (cached) {
      const live = await this.prisma.profile.findUnique({
        where: { id: cached.id },
        select: { isActive: true, email: true },
      });
      if (live?.isActive === false) throw new ForbiddenException("Your account is deactivated. Contact the gym.");
      req.user = {
        id: cached.id,
        email: live?.email || cached.email,
        role: cached.role,
        fullName: cached.fullName,
      };
      return true;
    }

    const client = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user?.id) {
      throw new UnauthorizedException("Invalid or expired token");
    }

    const userId = data.user.id;
    const email = (data.user.email || `${userId}@unknown.local`).toLowerCase();
    let profile = await this.prisma.profile.findUnique({
      where: { id: userId },
    });
    if (!profile) {
      try {
        profile = await this.prisma.profile.create({
          data: {
            id: userId,
            email,
            role: "member",
          },
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
        profile = await this.prisma.profile.findUnique({ where: { id: userId } });
        if (!profile) throw error;
      }
    }
    if (profile.isActive === false) throw new ForbiddenException("Your account is deactivated. Contact the gym.");
    if (profile.email.toLowerCase() !== email) {
      await this.prisma.profile.update({ where: { id: profile.id }, data: { email } });
      profile.email = email;
    }
    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      fullName: profile.fullName,
    };
    remember(token, req.user);
    return true;
  }
}
