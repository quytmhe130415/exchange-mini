import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';
import { AppModule } from './app.module';
import { Logger, ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('PortfolioService');
  
  // Khởi tạo Nest Application dạng Hybrid
  const app = await NestFactory.create(AppModule);

  // Áp dụng Global ValidationPipe để tự động xác thực các DTO
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // 1. Kết nối Microservice gRPC
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.GRPC,
    options: {
      url: '0.0.0.0:50052',
      package: 'portfolio',
      protoPath: join(__dirname, '../../proto/portfolio.proto'),
      loader: {
        keepCase: true,
        longs: String,
        enums: String,
        defaults: true,
        oneofs: true,
      },
    },
  });

  // 2. Kết nối Microservice Kafka
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'portfolio-saga-consumer',
        brokers: process.env.KAFKA_BROKERS ? process.env.KAFKA_BROKERS.split(',') : ['localhost:9094'],
      },
      consumer: {
        groupId: 'portfolio-saga-group',
      },
    },
  });

  // Khởi chạy toàn bộ microservices đã đăng ký
  await app.startAllMicroservices();
  logger.log('🚀 Portfolio microservices (gRPC & Kafka) started');

  // Khởi chạy HTTP server cho portfolio-service (chạy port 3002)
  await app.listen(3002);
  logger.log('🚀 Portfolio HTTP Server started on port 3002');
}
bootstrap();
