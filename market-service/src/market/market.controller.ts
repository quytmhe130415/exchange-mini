import { Controller } from '@nestjs/common';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { MarketService } from './market.service';
import * as grpc from '@grpc/grpc-js';

@Controller()
export class MarketController {
  constructor(private readonly marketService: MarketService) {}

  @GrpcMethod('MarketService', 'GetSymbols')
  getSymbols() {
    return {
      symbols: this.marketService.getSymbols(),
    };
  }

  @GrpcMethod('MarketService', 'GetPrices')
  getPrices() {
    return {
      prices: this.marketService.getPrices(),
    };
  }

  @GrpcMethod('MarketService', 'GetPrice')
  getPrice(data: { symbol: string }) {
    const priceInfo = this.marketService.getPrice(data.symbol);
    if (!priceInfo) {
      throw new RpcException({
        code: grpc.status.NOT_FOUND,
        message: `Symbol ${data.symbol} not found`,
      });
    }
    return priceInfo;
  }
}
