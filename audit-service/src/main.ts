import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('AuditService');

  // Khởi tạo Nest Application dạng hybrid
  const app = await NestFactory.create(AppModule);

  // Cấu hình CORS cho REST endpoint
  app.enableCors({
    origin: '*',
  });

  // Kết nối Microservice Kafka
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'audit-kafka-client',
        brokers: process.env.KAFKA_BROKERS ? process.env.KAFKA_BROKERS.split(',') : ['localhost:9094'],
      },
      consumer: {
        groupId: 'audit-consumer-group',
      },
    },
  });

  // Khởi động microservice
  await app.startAllMicroservices();
  logger.log('🚀 Audit Kafka listener started');

  // Chạy HTTP Server trên port 3003 cho Client fetch logs
  await app.listen(3003);
  logger.log('🚀 Audit HTTP Server started on port 3003');
}
bootstrap();
