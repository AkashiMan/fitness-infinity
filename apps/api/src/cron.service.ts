import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { BookingService } from "./booking/booking.service";

@Injectable()
export class CronService {
  private readonly log = new Logger(CronService.name);
  constructor(private readonly booking: BookingService) {}

  @Cron("* * * * *")
  async expireHolds() {
    const n = await this.booking.expireStaleHolds();
    if (n) this.log.log(`Expired ${n} unpaid reservation hold(s)`);
  }
}
