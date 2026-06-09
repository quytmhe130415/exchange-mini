import { Controller, Get, Post, Param, Body, Inject, OnModuleInit, BadRequestException, NotFoundException, UseGuards } from '@nestjs/common';
import { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom, Observable } from 'rxjs';
import { RateLimitGuard } from '../common/guards/rate-limit.guard';

interface PlaceOrderRequest {
  userId: string;
  symbol: string;
  side: string;
  quantity: number;
}

interface OrderResponse {
  orderId: string;
  userId: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  totalValue: number;
  status: string;
  rejectReason: string;
  createdAt: string;
}

interface Holding {
  symbol: string;
  quantity: number;
  currentPrice: number;
  totalValue: number;
}

interface PortfolioResponse {
  userId: string;
  cash: number;
  holdings: Holding[];
  totalValue: number;
}

interface PortfolioGrpcService {
  placeOrder(data: PlaceOrderRequest): Observable<OrderResponse>;
  getPortfolio(data: { userId: string }): Observable<PortfolioResponse>;
  getOrder(data: { orderId: string }): Observable<OrderResponse>;
  getOrders(data: { userId: string }): Observable<{ orders: OrderResponse[] }>;
}

@Controller('api/v1')
export class PortfolioController implements OnModuleInit {
  private portfolioGrpcService: PortfolioGrpcService;

  constructor(@Inject('PORTFOLIO_PACKAGE') private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.portfolioGrpcService = this.client.getService<PortfolioGrpcService>('PortfolioService');
  }

  @Get('portfolio/:userId')
  async getPortfolio(@Param('userId') userId: string) {
    try {
      const resp = await firstValueFrom(this.portfolioGrpcService.getPortfolio({ userId }));
      return resp;
    } catch (err) {
      throw new NotFoundException(`Portfolio for user ${userId} not found`);
    }
  }

  @Get('orders/user/:userId')
  async getOrdersByUser(@Param('userId') userId: string) {
    try {
      const resp = await firstValueFrom(this.portfolioGrpcService.getOrders({ userId }));
      return resp.orders;
    } catch (err: any) {
      throw new NotFoundException(err.message || `Orders for user ${userId} not found`);
    }
  }

  @Post('orders')
  @UseGuards(RateLimitGuard)
  async placeOrder(
    @Body('userId') userId: string,
    @Body('symbol') symbol: string,
    @Body('side') side: string,
    @Body('quantity') quantity: number,
  ) {
    if (!userId || !symbol || !side || quantity === undefined) {
      throw new BadRequestException('Missing required fields: userId, symbol, side, quantity');
    }
    try {
      const order = await firstValueFrom(
        this.portfolioGrpcService.placeOrder({ userId, symbol, side, quantity }),
      );
      return order;
    } catch (err: any) {
      throw new BadRequestException(err.message || 'Failed to place order');
    }
  }

  @Get('orders/:orderId')
  async getOrder(@Param('orderId') orderId: string) {
    try {
      const order = await firstValueFrom(this.portfolioGrpcService.getOrder({ orderId }));
      return order;
    } catch (err) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }
  }
}
