import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderEntity } from '../database/entities/order.entity';
import { PortfolioEntity } from '../database/entities/portfolio.entity';
import { HoldingEntity } from '../database/entities/holding.entity';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';
import { RedisModule } from '../redis/redis.module';

@Module({
  imports: [
    RedisModule,
    TypeOrmModule.forFeature([
      OrderEntity,
      PortfolioEntity,
      HoldingEntity,
      OutboxEventEntity,
    ]),
    ClientsModule.register([
      {
        name: 'MARKET_PACKAGE',
        transport: Transport.GRPC,
        options: {
          url: process.env.MARKET_GRPC_URL || 'localhost:50051', // Gọi tới market-service gRPC server
          package: 'market',
          protoPath: join(__dirname, '../../../proto/market.proto'),
          loader: {
            keepCase: true,
            longs: String,
            enums: String,
            defaults: true,
            oneofs: true,
          },
        },
      },
    ]),
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService, TypeOrmModule],
})
export class OrdersModule {}
