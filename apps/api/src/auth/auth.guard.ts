import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import jwt from "jsonwebtoken";
import { PrismaService } from "../prisma";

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

    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) throw new UnauthorizedException("Server auth is not configured");

    try {
      const payload = jwt.verify(token, secret, {
        algorithms: ["HS256"],
      }) as { sub: string; email?: string };
      const profile = await this.prisma.profile.findUnique({
        where: { id: payload.sub },
      });
      if (!profile) {
        const created = await this.prisma.profile.create({
          data: {
            id: payload.sub,
            email: (payload.email || `${payload.sub}@unknown.local`).toLowerCase(),
            role: "member",
          },
        });
        req.user = {
          id: created.id,
          email: created.email,
          role: created.role,
          fullName: created.fullName,
        };
        return true;
      }
      req.user = {
        id: profile.id,
        email: profile.email,
        role: profile.role,
        fullName: profile.fullName,
      };
      return true;
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }
  }
}
