import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { AuthController } from "./auth/auth.controller";
import { AuthGuard } from "./auth/auth.guard";
import { RolesGuard } from "./auth/roles.guard";
import { BookingService } from "./booking/booking.service";
import { AdminCertificateController, TrainerCertificateController } from "./certificates/certificates.controller";
import { CertificateService } from "./certificates/certificate.service";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";
import { MeController } from "./me.controller";
import { RegisterController } from "./register.controller";
import { AdminController } from "./admin.controller";
import { MemberController } from "./member.controller";
import { TrainerController } from "./trainer.controller";
import { AdminSiteController, PublicSiteController } from "./site.controller";
import { AdminAttendanceController, MemberAttendanceController, PublicCheckInController } from "./attendance/attendance.controller";
import { MessagesController } from "./messages/messages.controller";
import { MessagesService } from "./messages/messages.service";
import { AttendanceService } from "./attendance/attendance.service";
import { ReportsController } from "./reports/reports.controller";
import { ExportsController } from "./reports/exports.controller";
import { ReportsService } from "./reports/reports.service";
import { ExportsService } from "./reports/exports.service";
import { RoleChangeService } from "./roles/role-change.service";
import { CronService } from "./cron.service";
import { FilesController } from "./files.controller";
import { HealthController } from "./health.controller";
import { MayaController } from "./maya/maya.controller";
import { MayaService } from "./maya/maya.service";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ["../../.env", ".env"] }),
    ScheduleModule.forRoot(),
  ],
  controllers: [
    MeController,
    RegisterController,
    AdminController,
    ReportsController,
    ExportsController,
    MemberAttendanceController,
    AdminAttendanceController,
    PublicCheckInController,
    MessagesController,
    AdminCertificateController,
    MemberController,
    TrainerController,
    TrainerCertificateController,
    PublicSiteController,
    AdminSiteController,
    HealthController,
    FilesController,
    AuthController,
    MayaController,
  ],
  providers: [
    PrismaService,
    StorageService,
    BookingService,
    MayaService,
    CronService,
    RoleChangeService,
    ReportsService,
    ExportsService,
    AttendanceService,
    MessagesService,
    CertificateService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
