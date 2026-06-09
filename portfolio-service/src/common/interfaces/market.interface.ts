import { Observable } from 'rxjs';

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

export interface MarketGrpcService {
  getSymbols(data: {}): Observable<{ symbols: SymbolInfo[] }>;
  getPrices(data: {}): Observable<{ prices: PriceInfo[] }>;
  getPrice(data: { symbol: string }): Observable<PriceInfo>;
}
