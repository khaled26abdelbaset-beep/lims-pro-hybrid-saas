import { Controller, Get, Inject, Query, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { Public } from '../../common/auth.guard';
import { RealtimeService } from '../../common/realtime.service';

@Controller('api/v1/realtime')
export class RealtimeController {
  constructor(@Inject(RealtimeService) private readonly realtime: RealtimeService) {}

  @Public()
  @Sse('events')
  streamEvents(@Query('tenantId') tenantId = ''): Observable<{ data: any }> {
    return this.realtime.subscribeTenant(tenantId);
  }

  @Public()
  @Get('recent')
  recentEvents(@Query('tenantId') tenantId = '') {
    return this.realtime.getRecentEvents(tenantId);
  }
}
