import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "../prisma";
import { authSecret, readAccess } from "./tokens";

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
    if (!authSecret()) throw new UnauthorizedException("Server auth is not configured");

    const claims = readAccess(token);
    if (!claims) throw new UnauthorizedException("Invalid or expired token");

    const account = await this.prisma.loginAccount.findUnique({
      where: { id: claims.sub },
      select: { sessionVersion: true, email: true },
    });
    if (!account || account.sessionVersion !== claims.sv) {
      throw new UnauthorizedException("Invalid or expired token");
    }

    const profile = await this.prisma.profile.findUnique({ where: { id: claims.sub } });
    if (!profile || !["admin", "member", "trainer", "super_admin"].includes(profile.role)) {
      throw new UnauthorizedException("Invalid or expired token");
    }
    if (profile.isActive === false) throw new ForbiddenException("Your account is deactivated. Contact the gym.");

    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      fullName: profile.fullName,
    };
    return true;
  }
}
