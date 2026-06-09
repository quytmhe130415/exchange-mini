import { Controller, Logger, Inject, OnModuleInit } from '@nestjs/common';
import { EventPattern, Payload, ClientGrpc } from '@nestjs/microservices';
import { SocketGateway } from './socket.gateway';
import { Cron } from '@nestjs/schedule';
import { firstValueFrom, Observable } from 'rxjs';

interface PriceInfo {
  symbol: string;
  price: number;
  currency: string;
  updatedAt: string;
}

interface MarketGrpcService {
  getPrices(data: {}): Observable<{ prices: PriceInfo[] }>;
}

@Controller()
export class KafkaWsConsumer implements OnModuleInit {
  private readonly logger = new Logger(KafkaWsConsumer.name);
  private marketGrpcService: MarketGrpcService;

  constructor(
    private readonly socketGateway: SocketGateway,
    @Inject('MARKET_PACKAGE') private readonly marketClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.marketGrpcService = this.marketClient.getService<MarketGrpcService>('MarketService');
  }

  // 1. Consume events từ Kafka và push qua WebSockets tới user
  @EventPattern('order-events')
  async handleOrderEvents(@Payload() message: any) {
    let value = message;
    if (typeof message === 'string') {
      value = JSON.parse(message);
    } else if (message.value) {
      value = typeof message.value === 'string' ? JSON.parse(message.value) : message.value;
    }

    const { eventType, payload } = value;
    this.logger.log(`[GATEWAY-KAFKA] Received Kafka event ${eventType}`);

    if (eventType === 'ORDER_EXECUTED' || eventType === 'ORDER_REJECTED' || eventType === 'ORDER_CREATED') {
      const { userId, orderId, symbol, side, quantity, price, totalValue, rejectReason } = payload;
      
      // Push event tới room user:${userId}
      this.socketGateway.emitOrderUpdate(userId, {
        eventType,
        orderId,
        symbol,
        side,
        quantity,
        price: price || 0,
        totalValue: totalValue || 0,
        status: eventType === 'ORDER_EXECUTED' ? 'FILLED' : eventType === 'ORDER_REJECTED' ? 'REJECTED' : 'PENDING',
        rejectReason: rejectReason || '',
        timestamp: new Date().toISOString(),
      });
    }
  }

  // 2. Cron job định kỳ lấy giá từ Market Service và push qua WS cho Client (room prices)
  @Cron('*/2 * * * * *', { name: 'broadcast-prices' }) // Mỗi 2 giây cập nhật giá real-time
  async broadcastPrices() {
    try {
      const resp = await firstValueFrom(this.marketGrpcService.getPrices({}));
      this.socketGateway.emitPriceUpdate(resp.prices);
    } catch (err) {
      this.logger.error('Failed to broadcast real-time prices to WebSockets', err);
    }
  }
}
