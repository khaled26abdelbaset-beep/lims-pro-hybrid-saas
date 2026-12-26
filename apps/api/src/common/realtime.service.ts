import { Injectable } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import { filter, map } from 'rxjs/operators';

export interface LimsRealtimeEvent {
  id: string;
  tenantId: string;
  type: string;
  channel: string;
  summaryAr: string;
  entityType?: string;
  entityId?: string;
  timestamp: string;
}

@Injectable()
export class RealtimeService {
  private readonly stream$ = new Subject<LimsRealtimeEvent>();
  private readonly recent: LimsRealtimeEvent[] = [];

  emit(event: Omit<LimsRealtimeEvent, 'id' | 'timestamp'>) {
    const full: LimsRealtimeEvent = {
      ...event,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };
    this.recent.unshift(full);
    if (this.recent.length > 50) this.recent.pop();
    this.stream$.next(full);
    return full;
  }

  subscribeTenant(tenantId: string): Observable<{ data: LimsRealtimeEvent }> {
    return this.stream$.asObservable().pipe(
      filter((ev) => !tenantId || ev.tenantId === tenantId),
      map((ev) => ({ data: ev })),
    );
  }

  getRecentEvents(tenantId: string) {
    return this.recent.filter((e) => e.tenantId === tenantId).slice(0, 20);
  }
}
