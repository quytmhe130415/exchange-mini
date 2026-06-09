import { Controller, Logger, Inject, OnModuleInit } from '@nestjs/common';
import { EventPattern, Payload, ClientGrpc } from '@nestjs/microservices';
import { DataSource } from 'typeorm';
import { OrderEntity } from '../database/entities/order.entity';
import { PortfolioEntity } from '../database/entities/portfolio.entity';
import { HoldingEntity } from '../database/entities/holding.entity';
import { OutboxEventEntity } from '../database/entities/outbox-event.entity';
import { firstValueFrom } from 'rxjs';
import { 
  ORDER_SIDE_BUY, 
  ORDER_SIDE_SELL, 
  ORDER_STATUS_PENDING, 
  ORDER_STATUS_FILLED, 
  ORDER_STATUS_REJECTED, 
  EVENT_TYPE_ORDER_CREATED, 
  EVENT_TYPE_ORDER_EXECUTED, 
  EVENT_TYPE_ORDER_REJECTED, 
  MARKET_PACKAGE, 
  MARKET_SERVICE, 
  KAFKA_TOPIC_ORDER_EVENTS 
} from '../common/constants/order.constants';
import { PriceInfo, MarketGrpcService } from '../common/interfaces/market.interface';

@Controller()
export class SagaConsumer implements OnModuleInit {
  private readonly logger = new Logger(SagaConsumer.name);
  private marketGrpcService: MarketGrpcService;

  constructor(
    private readonly dataSource: DataSource,
    @Inject(MARKET_PACKAGE)
    private readonly grpcClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.marketGrpcService = this.grpcClient.getService<MarketGrpcService>(MARKET_SERVICE);
  }

  @EventPattern(KAFKA_TOPIC_ORDER_EVENTS)
  async handleOrderEvents(@Payload() message: any) {
    // Kafkajs gửi message có định dạng buffer hoặc object tùy cấu hình client.
    // NestJS Kafka parser thường giải mã sẵn message.
    let value = message;
    if (typeof message === 'string') {
      value = JSON.parse(message);
    } else if (message.value) {
      value = typeof message.value === 'string' ? JSON.parse(message.value) : message.value;
    }

    const { eventType, payload } = value;
    
    // Chúng ta chỉ quan tâm tới event ORDER_CREATED để bắt đầu khớp lệnh
    if (eventType !== EVENT_TYPE_ORDER_CREATED) {
      return;
    }

    const { orderId, userId, symbol, side, quantity } = payload;
    this.logger.log(`[SAGA] Received ORDER_CREATED for order ${orderId}, processing saga...`);

    // 1. Lấy giá từ Market gRPC
    let currentPrice = 0;
    try {
      const priceResp = await firstValueFrom(this.marketGrpcService.getPrice({ symbol }));
      currentPrice = priceResp.price;
      this.logger.log(`[SAGA] Current price for ${symbol} is $${currentPrice}`);
    } catch (err) {
      this.logger.error(`[SAGA] Failed to fetch price for ${symbol} from Market Service, rejecting order.`, err);
      await this.rejectOrder(orderId, userId, symbol, side, quantity, 0, 'Market Service unavailable');
      return;
    }

    // 2. Thực hiện khớp lệnh trong Database Transaction
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const order = await queryRunner.manager.findOne(OrderEntity, { where: { orderId } });
      if (!order || order.status !== ORDER_STATUS_PENDING) {
        this.logger.warn(`[SAGA] Order ${orderId} not found or not in PENDING state.`);
        await queryRunner.rollbackTransaction();
        return;
      }

      const portfolio = await queryRunner.manager.findOne(PortfolioEntity, { where: { userId } });
      if (!portfolio) {
        throw new Error(`Portfolio for user ${userId} not found`);
      }

      const totalValue = currentPrice * quantity;

      if (side === ORDER_SIDE_BUY) {
        // Kiểm tra tiền
        if (portfolio.cash < totalValue) {
          this.logger.warn(`[SAGA] User ${userId} has insufficient cash. Required: $${totalValue}, available: $${portfolio.cash}`);
          order.status = ORDER_STATUS_REJECTED;
          order.rejectReason = 'Insufficient balance';
          order.price = currentPrice;
          order.totalValue = totalValue;

          const outbox = new OutboxEventEntity();
          outbox.eventType = EVENT_TYPE_ORDER_REJECTED;
          outbox.payload = { 
            orderId, 
            userId, 
            symbol, 
            side, 
            quantity, 
            price: currentPrice, 
            totalValue, 
            rejectReason: 'Insufficient balance' 
          };
          
          await queryRunner.manager.save(order);
          await queryRunner.manager.save(outbox);
        } else {
          // Trừ tiền
          portfolio.cash -= totalValue;
          await queryRunner.manager.save(portfolio);

          // Cộng holdings
          let holding = await queryRunner.manager.findOne(HoldingEntity, { where: { userId, symbol } });
          if (!holding) {
            holding = new HoldingEntity();
            holding.userId = userId;
            holding.symbol = symbol;
            holding.quantity = 0;
          }
          holding.quantity += quantity;
          await queryRunner.manager.save(holding);

          // Cập nhật order
          order.status = ORDER_STATUS_FILLED;
          order.price = currentPrice;
          order.totalValue = totalValue;
          await queryRunner.manager.save(order);

          // Tạo outbox
          const outbox = new OutboxEventEntity();
          outbox.eventType = EVENT_TYPE_ORDER_EXECUTED;
          outbox.payload = { orderId, userId, symbol, side, quantity, price: currentPrice, totalValue };
          await queryRunner.manager.save(outbox);

          this.logger.log(`[SAGA] Order ${orderId} executed successfully (BUY FILLED).`);
        }
      } else if (side === ORDER_SIDE_SELL) {
        // Kiểm tra holding asset
        const holding = await queryRunner.manager.findOne(HoldingEntity, { where: { userId, symbol } });
        if (!holding || holding.quantity < quantity) {
          this.logger.warn(`[SAGA] User ${userId} has insufficient holdings for ${symbol}. Required: ${quantity}, available: ${holding ? holding.quantity : 0}`);
          order.status = ORDER_STATUS_REJECTED;
          order.rejectReason = 'Insufficient assets';
          order.price = currentPrice;
          order.totalValue = totalValue;

          const outbox = new OutboxEventEntity();
          outbox.eventType = EVENT_TYPE_ORDER_REJECTED;
          outbox.payload = { 
            orderId, 
            userId, 
            symbol, 
            side, 
            quantity, 
            price: currentPrice, 
            totalValue, 
            rejectReason: 'Insufficient assets' 
          };
          
          await queryRunner.manager.save(order);
          await queryRunner.manager.save(outbox);
        } else {
          // Trừ holdings
          holding.quantity -= quantity;
          await queryRunner.manager.save(holding);

          // Cộng tiền
          portfolio.cash += totalValue;
          await queryRunner.manager.save(portfolio);

          // Cập nhật order
          order.status = ORDER_STATUS_FILLED;
          order.price = currentPrice;
          order.totalValue = totalValue;
          await queryRunner.manager.save(order);

          // Tạo outbox
          const outbox = new OutboxEventEntity();
          outbox.eventType = EVENT_TYPE_ORDER_EXECUTED;
          outbox.payload = { orderId, userId, symbol, side, quantity, price: currentPrice, totalValue };
          await queryRunner.manager.save(outbox);

          this.logger.log(`[SAGA] Order ${orderId} executed successfully (SELL FILLED).`);
        }
      }

      await queryRunner.commitTransaction();

    } catch (err) {
      this.logger.error(`[SAGA] Transaction failed for order ${orderId}, rolling back.`, err);
      await queryRunner.rollbackTransaction();
      // Đánh dấu reject nếu crash nửa chừng
      await this.rejectOrder(orderId, userId, symbol, side, quantity, currentPrice, 'Internal error during matching');
    } finally {
      await queryRunner.release();
    }
  }

  // Hàm helper để reject order trong trường hợp không thể hoàn tất transaction/gRPC
  private async rejectOrder(
    orderId: string,
    userId: string,
    symbol: string,
    side: string,
    quantity: number,
    price: number,
    reason: string,
  ) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const order = await queryRunner.manager.findOne(OrderEntity, { where: { orderId } });
      if (order && order.status === ORDER_STATUS_PENDING) {
        order.status = ORDER_STATUS_REJECTED;
        order.rejectReason = reason;
        order.price = price;
        order.totalValue = price * quantity;
        await queryRunner.manager.save(order);

        const outbox = new OutboxEventEntity();
        outbox.eventType = EVENT_TYPE_ORDER_REJECTED;
        outbox.payload = {
          orderId,
          userId,
          symbol,
          side,
          quantity,
          price,
          totalValue: price * quantity,
          rejectReason: reason,
        };
        await queryRunner.manager.save(outbox);
      }
      await queryRunner.commitTransaction();
    } catch (err) {
      this.logger.error('Failed to manually reject order', err);
      await queryRunner.rollbackTransaction();
    } finally {
      await queryRunner.release();
    }
  }
}
