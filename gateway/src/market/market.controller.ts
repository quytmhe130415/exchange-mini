import { Controller, Get, Param, Inject, OnModuleInit, NotFoundException } from '@nestjs/common';
import { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom, Observable } from 'rxjs';

interface SymbolInfo {
  symbol: string;
  name: string;
  minQuantity: number;
}

interface PriceInfo {
  symbol: string;
  price: number;
  currency: string;
  updatedAt: string;
}

interface MarketGrpcService {
  getSymbols(data: {}): Observable<{ symbols: SymbolInfo[] }>;
  getPrices(data: {}): Observable<{ prices: PriceInfo[] }>;
  getPrice(data: { symbol: string }): Observable<PriceInfo>;
}

@Controller('api/v1/market')
export class MarketController implements OnModuleInit {
  private marketGrpcService: MarketGrpcService;

  constructor(@Inject('MARKET_PACKAGE') private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.marketGrpcService = this.client.getService<MarketGrpcService>('MarketService');
  }

  @Get('symbols')
  async getSymbols() {
    const resp = await firstValueFrom(this.marketGrpcService.getSymbols({}));
    return resp.symbols;
  }

  @Get('prices')
  async getPrices() {
    const resp = await firstValueFrom(this.marketGrpcService.getPrices({}));
    return resp.prices;
  }

  @Get('prices/:symbol')
  async getPrice(@Param('symbol') symbol: string) {
    try {
      const priceInfo = await firstValueFrom(this.marketGrpcService.getPrice({ symbol }));
      return priceInfo;
    } catch (err) {
      throw new NotFoundException(`Symbol ${symbol} not found`);
    }
  }
}
