import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { MarketController } from './market/market.controller';
import { PortfolioController } from './portfolio/portfolio.controller';
import { SocketGateway } from './socket/socket.gateway';
import { KafkaWsConsumer } from './socket/kafka-ws.consumer';
import { join } from 'path';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    RedisModule,
    ScheduleModule.forRoot(),
    ClientsModule.register([
      {
        name: 'MARKET_PACKAGE',
        transport: Transport.GRPC,
        options: {
          url: process.env.MARKET_GRPC_URL || 'localhost:50051', // Gọi tới market-service gRPC server
          package: 'market',
          protoPath: join(__dirname, '../../proto/market.proto'),
          loader: {
            keepCase: true,
            longs: String,
            enums: String,
            defaults: true,
            oneofs: true,
          },
        },
      },
      {
        name: 'PORTFOLIO_PACKAGE',
        transport: Transport.GRPC,
        options: {
          url: process.env.PORTFOLIO_GRPC_URL || 'localhost:50052',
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
      },
    ]),
  ],
  controllers: [MarketController, PortfolioController, KafkaWsConsumer],
  providers: [SocketGateway],
})
export class AppModule {}
