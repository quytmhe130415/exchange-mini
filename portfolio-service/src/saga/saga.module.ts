import { Module } from '@nestjs/common';
import { SagaConsumer } from './saga.consumer';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'MARKET_PACKAGE',
        transport: Transport.GRPC,
        options: {
          url: process.env.MARKET_GRPC_URL || 'localhost:50051',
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
  controllers: [SagaConsumer],
})
export class SagaModule {}
