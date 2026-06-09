import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

export interface SymbolInfo {
  symbol: string;
  name: string;
  minQuantity: number;
}

export interface PriceInfo {
  symbol: string;
  price: number;
  currency: string;
  updatedAt: string;
}

@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  // Danh sách symbols được hỗ trợ
  private readonly symbols: SymbolInfo[] = [
    { symbol: 'BTC', name: 'Bitcoin', minQuantity: 0.0001 },
    { symbol: 'ETH', name: 'Ethereum', minQuantity: 0.001 },
    { symbol: 'SOL', name: 'Solana', minQuantity: 0.01 },
    { symbol: 'BNB', name: 'Binance Coin', minQuantity: 0.01 },
  ];

  // Map lưu giá real-time hiện tại
  private prices = new Map<string, number>([
    ['BTC', 65000.0],
    ['ETH', 3200.0],
    ['SOL', 150.0],
    ['BNB', 550.0],
  ]);

  getSymbols(): SymbolInfo[] {
    return this.symbols;
  }

  getPrices(): PriceInfo[] {
    return Array.from(this.prices.entries()).map(([symbol, price]) => ({
      symbol,
      price,
      currency: 'USD',
      updatedAt: new Date().toISOString(),
    }));
  }

  getPrice(symbol: string): PriceInfo | null {
    const upperSymbol = symbol.toUpperCase();
    if (!this.prices.has(upperSymbol)) {
      return null;
    }
    return {
      symbol: upperSymbol,
      price: this.prices.get(upperSymbol)!,
      currency: 'USD',
      updatedAt: new Date().toISOString(),
    };
  }

  // Cron chạy mỗi 5 giây để giả lập giá dao động +-2%
  @Cron('*/5 * * * * *')
  handleCron() {
    for (const [symbol, currentPrice] of this.prices.entries()) {
      // Dao động ngẫu nhiên trong khoảng [-2%, +2%]
      const changePercent = (Math.random() - 0.5) * 4; // [-2, +2]
      const delta = (currentPrice * changePercent) / 100;
      const newPrice = Math.round((currentPrice + delta) * 100) / 100;
      this.prices.set(symbol, newPrice);
    }
    this.logger.debug(`Prices updated: BTC=${this.prices.get('BTC')}, ETH=${this.prices.get('ETH')}, SOL=${this.prices.get('SOL')}, BNB=${this.prices.get('BNB')}`);
  }
}
