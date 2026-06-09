import { Injectable, Logger, Inject, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { OrderEntity } from '../database/entities/order.entity';
import { PortfolioEntity } from '../database/entities/portfolio.entity';
import { HoldingEntity } from '../database/entities/holding.entity';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';
import { ClientGrpc, RpcException } from '@nestjs/microservices';
import { v4 as uuidv4 } from 'uuid';
import { firstValueFrom } from 'rxjs';
import * as grpc from '@grpc/grpc-js';
import { 
  ORDER_SIDE_BUY, 
  ORDER_SIDE_SELL, 
  ORDER_STATUS_PENDING, 
  EVENT_TYPE_ORDER_CREATED, 
  MARKET_PACKAGE, 
  MARKET_SERVICE 
} from '../common/constants/order.constants';
import { PriceInfo, MarketGrpcService } from '../common/interfaces/market.interface';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);
  private marketGrpcService: MarketGrpcService;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(OrderEntity)
    private readonly orderRepository: Repository<OrderEntity>,
    @InjectRepository(PortfolioEntity)
    private readonly portfolioRepository: Repository<PortfolioEntity>,
    @InjectRepository(HoldingEntity)
    private readonly holdingRepository: Repository<HoldingEntity>,
    @Inject(MARKET_PACKAGE)
    private readonly grpcClient: ClientGrpc,
    private readonly redisService: RedisService,
  ) {}

  onModuleInit() {
    this.marketGrpcService = this.grpcClient.getService<MarketGrpcService>(MARKET_SERVICE);
  }

  // 1. Place Order (Transaction: Order PENDING + Outbox Event ORDER_CREATED + Idempotency Lock)
  async placeOrder(userId: string, symbol: string, side: string, quantity: number): Promise<OrderEntity> {
    const upperSymbol = symbol.toUpperCase();
    const upperSide = side.toUpperCase();

    if (upperSide !== ORDER_SIDE_BUY && upperSide !== ORDER_SIDE_SELL) {
      throw new RpcException({
        code: grpc.status.INVALID_ARGUMENT,
        message: 'Side must be BUY or SELL',
      });
    }

    if (quantity <= 0) {
      throw new RpcException({
        code: grpc.status.INVALID_ARGUMENT,
        message: 'Quantity must be greater than 0',
      });
    }

    // --- Tích hợp Idempotency Lock bằng Redis ---
    const lockKey = `idempotency:order:${userId}:${upperSymbol}:${upperSide}:${quantity}`;
    const isLocked = await this.redisService.setLock(lockKey, 2000); // Hết hạn sau 2 giây
    if (!isLocked) {
      this.logger.warn(`Duplicate order placement detected for user ${userId}: ${upperSide} ${quantity} ${upperSymbol}`);
      throw new RpcException({
        code: grpc.status.ABORTED,
        message: 'Duplicate order detected. Please wait a moment.',
      });
    }
    // ---------------------------------------------

    // Kiểm tra portfolio có tồn tại không
    const portfolio = await this.portfolioRepository.findOne({ where: { userId } });
    if (!portfolio) {
      throw new RpcException({
        code: grpc.status.NOT_FOUND,
        message: `Portfolio for user ${userId} not found`,
      });
    }

    // Kiểm tra symbol qua Market gRPC để xem có hỗ trợ không
    let symbolExists = false;
    try {
      const symbolsResp = await firstValueFrom(this.marketGrpcService.getSymbols({}));
      symbolExists = symbolsResp.symbols.some(s => s.symbol === upperSymbol);
    } catch (err) {
      this.logger.error('Failed to communicate with Market Service', err);
      throw new RpcException({
        code: grpc.status.UNAVAILABLE,
        message: 'Market Service is unavailable',
      });
    }

    if (!symbolExists) {
      throw new RpcException({
        code: grpc.status.NOT_FOUND,
        message: `Symbol ${upperSymbol} is not supported by Market Service`,
      });
    }

    const orderId = uuidv4();
    const order = new OrderEntity();
    order.orderId = orderId;
    order.userId = userId;
    order.symbol = upperSymbol;
    order.side = upperSide;
    order.quantity = quantity;
    order.status = ORDER_STATUS_PENDING;

    const outbox = new OutboxEventEntity();
    outbox.eventType = EVENT_TYPE_ORDER_CREATED;
    outbox.payload = {
      orderId,
      userId,
      symbol: upperSymbol,
      side: upperSide,
      quantity,
    };
    outbox.published = false;

    // Chạy trong Database Transaction
    await this.dataSource.transaction(async (manager) => {
      await manager.save(order);
      await manager.save(outbox);
    });

    this.logger.log(`Order ${orderId} created as PENDING for user ${userId}`);
    return order;
  }

  // 2. Get Portfolio (Tính toán real-time totalValue bằng cách gọi gRPC Market có Redis Caching)
  async getPortfolio(userId: string) {
    const portfolio = await this.portfolioRepository.findOne({ where: { userId } });
    if (!portfolio) {
      throw new RpcException({
        code: grpc.status.NOT_FOUND,
        message: `Portfolio for user ${userId} not found`,
      });
    }

    const holdings = await this.holdingRepository.find({ where: { userId } });

    // Gọi gRPC Market để lấy giá real-time (Có sử dụng Redis Caching)
    let marketPrices: PriceInfo[] = [];
    const cacheKey = 'market:prices';
    
    try {
      const cachedPrices = await this.redisService.get(cacheKey);
      if (cachedPrices) {
        marketPrices = JSON.parse(cachedPrices);
        this.logger.log('Fetched market prices from Redis cache');
      } else {
        const pricesResp = await firstValueFrom(this.marketGrpcService.getPrices({}));
        marketPrices = pricesResp.prices;
        // Cache trong 3 giây
        await this.redisService.set(cacheKey, JSON.stringify(marketPrices), 3);
        this.logger.log('Fetched market prices from Market Service gRPC and saved to Redis');
      }
    } catch (err) {
      this.logger.warn('Could not fetch real-time market prices, using mock 0.0', err);
    }

    const priceMap = new Map<string, number>(marketPrices.map(p => [p.symbol, p.price]));

    let totalHoldingsValue = 0;
    const enrichedHoldings = holdings.map(h => {
      const currentPrice = priceMap.get(h.symbol) || 0;
      const totalValue = h.quantity * currentPrice;
      totalHoldingsValue += totalValue;
      return {
        symbol: h.symbol,
        quantity: h.quantity,
        currentPrice,
        totalValue,
      };
    });

    return {
      userId: portfolio.userId,
      cash: portfolio.cash,
      holdings: enrichedHoldings,
      totalValue: portfolio.cash + totalHoldingsValue,
    };
  }

  // 3. Get Order
  async getOrder(orderId: string): Promise<OrderEntity> {
    const order = await this.orderRepository.findOne({ where: { orderId } });
    if (!order) {
      throw new RpcException({
        code: grpc.status.NOT_FOUND,
        message: `Order ${orderId} not found`,
      });
    }
    return order;
  }

  // 4. Get Orders By User
  async getOrdersByUser(userId: string): Promise<OrderEntity[]> {
    return this.orderRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }
}
