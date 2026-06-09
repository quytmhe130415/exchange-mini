import { Controller, Get, Query, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { AuditService } from './audit.service';

@Controller('api/v1/events')
export class AuditController {
  private readonly logger = new Logger(AuditController.name);

  constructor(private readonly auditService: AuditService) {}

  // 1. Lắng nghe Kafka topic 'order-events' để tự động ghi audit logs
  @EventPattern('order-events')
  async handleOrderEvents(@Payload() message: any) {
    let value = message;
    if (typeof message === 'string') {
      value = JSON.parse(message);
    } else if (message.value) {
      value = typeof message.value === 'string' ? JSON.parse(message.value) : message.value;
    }

    const { eventId, eventType, payload } = value;
    this.logger.log(`[AUDIT] Consumed Kafka event: ${eventType} with ID ${eventId}`);
    
    await this.auditService.logEvent(eventId, eventType, payload);
  }

  // 2. HTTP Endpoint GET /api/v1/events?userId=xxx&eventType=yyy để client tra cứu
  @Get()
  async getLogs(
    @Query('userId') userId?: string,
    @Query('eventType') eventType?: string,
  ) {
    return this.auditService.getLogs(userId, eventType);
  }
}
