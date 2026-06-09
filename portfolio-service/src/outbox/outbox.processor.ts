import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { ClientKafka } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';

@Processor('outbox-processor')
export class OutboxProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboxProcessor.name);

  constructor(
    @InjectRepository(OutboxEventEntity)
    private readonly outboxRepository: Repository<OutboxEventEntity>,
    @Inject('KAFKA_CLIENT')
    private readonly kafkaClient: ClientKafka,
  ) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    const { id, eventType, payload } = job.data;
    this.logger.log(`Processing outbox job ${job.id} for event ${id} (${eventType})`);

    try {
      // Gửi event sang Kafka
      // Kafka topic: 'order-events'
      await this.kafkaClient.emit('order-events', {
        key: id,
        value: JSON.stringify({
          eventId: id,
          eventType,
          payload,
          timestamp: new Date().toISOString(),
        }),
      }).toPromise();

      this.logger.log(`Successfully published event ${id} (${eventType}) to Kafka.`);

      // Cập nhật trạng thái published = true trong database
      await this.outboxRepository.update(id, { published: true });
      
    } catch (err) {
      this.logger.error(`Failed to publish event ${id} (${eventType}) to Kafka, job will fail/retry.`, err);
      throw err; // Ném lỗi để BullMQ xử lý retry tự động
    }
  }
}
