import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

@Injectable()
export class OutboxScheduler {
  private readonly logger = new Logger(OutboxScheduler.name);

  constructor(
    @InjectRepository(OutboxEventEntity)
    private readonly outboxRepository: Repository<OutboxEventEntity>,
    @InjectQueue('outbox-processor')
    private readonly outboxQueue: Queue,
  ) {}

  // Chạy mỗi 2 giây để quét outbox table
  @Cron('*/2 * * * * *', { name: 'poll-outbox-events' })
  async pollOutboxEvents() {
    // Lấy tối đa 50 events chưa publish cùng lúc để tránh quá tải
    const unpublishedEvents = await this.outboxRepository.find({
      where: { published: false },
      order: { createdAt: 'ASC' },
      take: 50,
    });

    if (unpublishedEvents.length > 0) {
      this.logger.debug(`Found ${unpublishedEvents.length} unpublished outbox events, adding to BullMQ...`);

      for (const event of unpublishedEvents) {
        // Đẩy vào BullMQ queue với jobId chính là event id để tránh trùng lặp (deduplication)
        await this.outboxQueue.add(
          'publish-event',
          {
            id: event.id,
            eventType: event.eventType,
            payload: event.payload,
          },
          {
            jobId: event.id,
            attempts: 5,
            backoff: {
              type: 'exponential',
              delay: 1000, // Thử lại sau 1s, 2s, 4s...
            },
          },
        );
      }
    }
  }
}
