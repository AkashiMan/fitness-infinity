import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { ROLES_KEY } from "./auth.decorators";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const user = context.switchToHttp().getRequest().user;
    if (!user) throw new ForbiddenException("You cannot access this workspace");
    if (roles.includes(user.role)) return true;
    // A super admin can open every admin route. A route that lists only
    // super_admin stays closed to a regular admin.
    if (user.role === "super_admin" && roles.includes("admin")) return true;
    throw new ForbiddenException("You cannot access this workspace");
  }
}
