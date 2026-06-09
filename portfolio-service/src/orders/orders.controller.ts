import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { OrdersService } from './orders.service';
import { PlaceOrderDto } from './dto/place-order.dto';
import { GetPortfolioDto } from './dto/get-portfolio.dto';
import { GetOrderDto } from './dto/get-order.dto';
import { GetOrdersDto } from './dto/get-orders.dto';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @GrpcMethod('PortfolioService', 'PlaceOrder')
  async placeOrder(data: PlaceOrderDto) {
    const order = await this.ordersService.placeOrder(
      data.userId,
      data.symbol,
      data.side,
      data.quantity,
    );
    return {
      orderId: order.orderId,
      userId: order.userId,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      price: order.price || 0,
      totalValue: order.totalValue || 0,
      status: order.status,
      rejectReason: order.rejectReason || '',
      createdAt: order.createdAt.toISOString(),
    };
  }

  @GrpcMethod('PortfolioService', 'GetPortfolio')
  async getPortfolio(data: GetPortfolioDto) {
    return this.ordersService.getPortfolio(data.userId);
  }

  @GrpcMethod('PortfolioService', 'GetOrder')
  async getOrder(data: GetOrderDto) {
    const order = await this.ordersService.getOrder(data.orderId);
    return {
      orderId: order.orderId,
      userId: order.userId,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      price: order.price || 0,
      totalValue: order.totalValue || 0,
      status: order.status,
      rejectReason: order.rejectReason || '',
      createdAt: order.createdAt.toISOString(),
    };
  }

  @GrpcMethod('PortfolioService', 'GetOrders')
  async getOrders(data: GetOrdersDto) {
    const orders = await this.ordersService.getOrdersByUser(data.userId);
    return {
      orders: orders.map((order) => ({
        orderId: order.orderId,
        userId: order.userId,
        symbol: order.symbol,
        side: order.side,
        quantity: order.quantity,
        price: order.price || 0,
        totalValue: order.totalValue || 0,
        status: order.status,
        rejectReason: order.rejectReason || '',
        createdAt: order.createdAt.toISOString(),
      })),
    };
  }
}
