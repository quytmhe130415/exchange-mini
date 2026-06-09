import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLogEntity } from '../database/entities/audit-log.entity';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly auditLogRepository: Repository<AuditLogEntity>,
  ) {}

  async logEvent(eventId: string, eventType: string, payload: any): Promise<AuditLogEntity> {
    this.logger.log(`Logging event ${eventId} (${eventType}) to database.`);
    const log = new AuditLogEntity();
    log.eventId = eventId;
    log.eventType = eventType;
    log.payload = payload;
    return this.auditLogRepository.save(log);
  }

  async getLogs(userId?: string, eventType?: string): Promise<AuditLogEntity[]> {
    const query = this.auditLogRepository.createQueryBuilder('log');

    if (userId) {
      // Vì payload lưu cấu trúc jsonb, TypeORM cho phép query nested fields
      query.andWhere("log.payload->>'userId' = :userId", { userId });
    }

    if (eventType) {
      query.andWhere('log.eventType = :eventType', { eventType });
    }

    query.orderBy('log.createdAt', 'DESC');
    return query.getMany();
  }
}
