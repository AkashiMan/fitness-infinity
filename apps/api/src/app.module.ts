import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { AuthGuard } from "./auth/auth.guard";
import { RolesGuard } from "./auth/roles.guard";
import { BookingService } from "./booking/booking.service";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";
import { ThemeController } from "./theme.controller";
import { MeController } from "./me.controller";
import { AdminController } from "./admin.controller";
import { MemberController } from "./member.controller";
import { TrainerController } from "./trainer.controller";
import { CronService } from "./cron.service";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ["../../.env", ".env"] }),
    ScheduleModule.forRoot(),
  ],
  controllers: [
    ThemeController,
    MeController,
    AdminController,
    MemberController,
    TrainerController,
  ],
  providers: [
    PrismaService,
    StorageService,
    BookingService,
    CronService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
