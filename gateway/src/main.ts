import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './adapters/redis.adapter';
import { Logger, ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const logger = new Logger('ApiGateway');
  
  const app = await NestFactory.create(AppModule);

  // 1. Cấu hình CORS
  app.enableCors({
    origin: '*',
  });

  // 2. Cấu hình Redis IoAdapter cho WebSockets
  const redisIoAdapter = new RedisIoAdapter(app);
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  // 3. Cấu hình Kafka Microservice để Gateway consume events và emit qua WS
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: 'gateway-kafka-client',
        brokers: (process.env.KAFKA_BROKERS || 'localhost:9094').split(','),
      },
      consumer: {
        groupId: 'gateway-ws-group',
      },
    },
  });

  // Khởi động Kafka microservice
  await app.startAllMicroservices();
  logger.log('🚀 Gateway Kafka Microservice listener started');

  // Global validation pipe
  app.useGlobalPipes(new ValidationPipe());

  // 4. Khởi chạy HTTP Server trên port 3000
  await app.listen(3000);
  logger.log('🚀 API Gateway HTTP Server started on port 3000');
}
bootstrap();
