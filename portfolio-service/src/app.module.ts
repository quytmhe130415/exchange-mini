import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';
import { OrdersModule } from './orders/orders.module';
import { OutboxModule } from './outbox/outbox.module';
import { SagaModule } from './saga/saga.module';
import { SeedService } from './database/seed.service';
import { RedisModule } from './redis/redis.module';

import { PortfolioEntity } from './database/entities/portfolio.entity';
import { HoldingEntity } from './database/entities/holding.entity';
import { OrderEntity } from './database/entities/order.entity';
import { OutboxEventEntity } from './database/entities/outbox-event.entity';

@Module({
  imports: [
    RedisModule,
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT) || 5433,
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'password',
      database: process.env.DB_NAME || 'tcx_mini',
      entities: [
        PortfolioEntity,
        HoldingEntity,
        OrderEntity,
        OutboxEventEntity,
      ],
      synchronize: true, // Chỉ dùng cho mock/assignment. Production dùng migrations.
    }),
    TypeOrmModule.forFeature([PortfolioEntity]),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT) || 6380, // Kết nối Redis ngoài Docker mapped
      },
    }),
    OrdersModule,
    OutboxModule,
    SagaModule,
  ],
  providers: [SeedService],
})
export class AppModule {}
