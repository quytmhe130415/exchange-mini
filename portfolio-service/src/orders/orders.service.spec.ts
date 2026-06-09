import { Test, TestingModule } from '@nestjs/testing';
import { OrdersService } from './orders.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OrderEntity } from '../database/entities/order.entity';
import { PortfolioEntity } from '../database/entities/portfolio.entity';
import { HoldingEntity } from '../database/entities/holding.entity';
import { DataSource, Repository } from 'typeorm';
import { RpcException } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';
import { 
  ORDER_SIDE_BUY, 
  ORDER_SIDE_SELL, 
  ORDER_STATUS_PENDING, 
  MARKET_PACKAGE 
} from '../common/constants/order.constants';
import { RedisService } from '../redis/redis.service';

describe('OrdersService', () => {
  let service: OrdersService;
  let orderRepository: jest.Mocked<Repository<OrderEntity>>;
  let portfolioRepository: jest.Mocked<Repository<PortfolioEntity>>;
  let holdingRepository: jest.Mocked<Repository<HoldingEntity>>;
  let dataSource: jest.Mocked<DataSource>;
  let redisService: jest.Mocked<RedisService>;

  const mockMarketGrpcService = {
    getSymbols: jest.fn(),
    getPrices: jest.fn(),
    getPrice: jest.fn(),
  };

  const mockGrpcClient = {
    getService: jest.fn().mockReturnValue(mockMarketGrpcService),
  };

  const mockEntityManager = {
    save: jest.fn().mockImplementation((entity) => Promise.resolve(entity)),
  };

  const mockDataSource = {
    transaction: jest.fn().mockImplementation((cb) => cb(mockEntityManager)),
  };

  const mockRedisService = {
    get: jest.fn(),
    set: jest.fn(),
    setLock: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: getRepositoryToken(OrderEntity),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(PortfolioEntity),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(HoldingEntity),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: MARKET_PACKAGE,
          useValue: mockGrpcClient,
        },
        {
          provide: RedisService,
          useValue: mockRedisService,
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    orderRepository = module.get(getRepositoryToken(OrderEntity));
    portfolioRepository = module.get(getRepositoryToken(PortfolioEntity));
    holdingRepository = module.get(getRepositoryToken(HoldingEntity));
    dataSource = module.get(DataSource);
    redisService = module.get(RedisService);

    // Kích hoạt onModuleInit để binding gRPC service mock
    service.onModuleInit();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('placeOrder', () => {
    it('should throw RpcException if side is not BUY or SELL', async () => {
      await expect(service.placeOrder('user-1', 'BTC', 'HOLD', 10)).rejects.toThrow(RpcException);
      await expect(service.placeOrder('user-1', 'BTC', 'HOLD', 10)).rejects.toThrow('Side must be BUY or SELL');
    });

    it('should throw RpcException if quantity is <= 0', async () => {
      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 0)).rejects.toThrow(RpcException);
      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, -5)).rejects.toThrow('Quantity must be greater than 0');
    });

    it('should throw RpcException if idempotency lock fails (duplicate order)', async () => {
      mockRedisService.setLock.mockResolvedValueOnce(false);

      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10)).rejects.toThrow('Duplicate order detected. Please wait a moment.');
      expect(redisService.setLock).toHaveBeenCalledWith('idempotency:order:user-1:BTC:BUY:10', 2000);
    });

    it('should throw RpcException if portfolio not found', async () => {
      mockRedisService.setLock.mockResolvedValueOnce(true);
      portfolioRepository.findOne.mockResolvedValue(null);

      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10)).rejects.toThrow(RpcException);
      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10)).rejects.toThrow('Portfolio for user user-1 not found');
    });

    it('should throw RpcException if symbol is not supported by Market Service', async () => {
      mockRedisService.setLock.mockResolvedValueOnce(true);
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 10000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      mockMarketGrpcService.getSymbols.mockReturnValue(of({ symbols: [{ symbol: 'BTC', name: 'Bitcoin', minQuantity: 0.001 }] }));

      await expect(service.placeOrder('user-1', 'ETH', ORDER_SIDE_BUY, 10)).rejects.toThrow(RpcException);
      await expect(service.placeOrder('user-1', 'ETH', ORDER_SIDE_BUY, 10)).rejects.toThrow('Symbol ETH is not supported by Market Service');
    });

    it('should throw RpcException if Market Service is unavailable', async () => {
      mockRedisService.setLock.mockResolvedValueOnce(true);
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 10000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      mockMarketGrpcService.getSymbols.mockReturnValue(throwError(() => new Error('Connection failed')));

      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10)).rejects.toThrow(RpcException);
      await expect(service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10)).rejects.toThrow('Market Service is unavailable');
    });

    it('should successfully place order and return pending order', async () => {
      mockRedisService.setLock.mockResolvedValueOnce(true);
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 10000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      mockMarketGrpcService.getSymbols.mockReturnValue(of({ symbols: [{ symbol: 'BTC', name: 'Bitcoin', minQuantity: 0.001 }] }));

      const result = await service.placeOrder('user-1', 'BTC', ORDER_SIDE_BUY, 10);

      expect(result).toBeDefined();
      expect(result.status).toBe(ORDER_STATUS_PENDING);
      expect(result.userId).toBe('user-1');
      expect(result.symbol).toBe('BTC');
      expect(result.side).toBe(ORDER_SIDE_BUY);
      expect(result.quantity).toBe(10);
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(mockEntityManager.save).toHaveBeenCalledTimes(2); // Saves order and outbox event
    });
  });

  describe('getPortfolio', () => {
    it('should throw RpcException if portfolio not found', async () => {
      portfolioRepository.findOne.mockResolvedValue(null);

      await expect(service.getPortfolio('user-1')).rejects.toThrow(RpcException);
      await expect(service.getPortfolio('user-1')).rejects.toThrow('Portfolio for user user-1 not found');
    });

    it('should return enriched portfolio value with market prices from gRPC and cache them', async () => {
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 5000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      const holding = new HoldingEntity();
      holding.userId = 'user-1';
      holding.symbol = 'BTC';
      holding.quantity = 2;
      holdingRepository.find.mockResolvedValue([holding]);

      // Cache miss
      mockRedisService.get.mockResolvedValueOnce(null);

      const mockPrices = [
        { symbol: 'BTC', price: 1500, currency: 'USD', updatedAt: '' }
      ];
      mockMarketGrpcService.getPrices.mockReturnValue(of({ prices: mockPrices }));

      const result = await service.getPortfolio('user-1');

      expect(result).toEqual({
        userId: 'user-1',
        cash: 5000,
        holdings: [
          {
            symbol: 'BTC',
            quantity: 2,
            currentPrice: 1500,
            totalValue: 3000,
          }
        ],
        totalValue: 8000,
      });

      expect(redisService.get).toHaveBeenCalledWith('market:prices');
      expect(redisService.set).toHaveBeenCalledWith('market:prices', JSON.stringify(mockPrices), 3);
    });

    it('should return enriched portfolio value using prices from Redis cache if available', async () => {
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 5000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      const holding = new HoldingEntity();
      holding.userId = 'user-1';
      holding.symbol = 'BTC';
      holding.quantity = 2;
      holdingRepository.find.mockResolvedValue([holding]);

      // Cache hit
      const mockPrices = [
        { symbol: 'BTC', price: 2000, currency: 'USD', updatedAt: '' }
      ];
      mockRedisService.get.mockResolvedValueOnce(JSON.stringify(mockPrices));

      const result = await service.getPortfolio('user-1');

      expect(result).toEqual({
        userId: 'user-1',
        cash: 5000,
        holdings: [
          {
            symbol: 'BTC',
            quantity: 2,
            currentPrice: 2000,
            totalValue: 4000,
          }
        ],
        totalValue: 9000, // 5000 + 4000
      });

      expect(redisService.get).toHaveBeenCalledWith('market:prices');
      // Không được gọi gRPC
      expect(mockMarketGrpcService.getPrices).not.toHaveBeenCalled();
      // Không được set đè cache
      expect(redisService.set).not.toHaveBeenCalled();
    });

    it('should fall back to currentPrice 0 if getPrices fails (cache miss)', async () => {
      const portfolio = new PortfolioEntity();
      portfolio.userId = 'user-1';
      portfolio.cash = 5000;
      portfolioRepository.findOne.mockResolvedValue(portfolio);

      const holding = new HoldingEntity();
      holding.userId = 'user-1';
      holding.symbol = 'BTC';
      holding.quantity = 2;
      holdingRepository.find.mockResolvedValue([holding]);

      // Cache miss
      mockRedisService.get.mockResolvedValueOnce(null);
      mockMarketGrpcService.getPrices.mockReturnValue(throwError(() => new Error('Market down')));

      const result = await service.getPortfolio('user-1');

      expect(result).toEqual({
        userId: 'user-1',
        cash: 5000,
        holdings: [
          {
            symbol: 'BTC',
            quantity: 2,
            currentPrice: 0,
            totalValue: 0,
          }
        ],
        totalValue: 5000,
      });
    });
  });

  describe('getOrder', () => {
    it('should throw RpcException if order not found', async () => {
      orderRepository.findOne.mockResolvedValue(null);

      await expect(service.getOrder('order-1')).rejects.toThrow(RpcException);
      await expect(service.getOrder('order-1')).rejects.toThrow('Order order-1 not found');
    });

    it('should return the order entity if found', async () => {
      const order = new OrderEntity();
      order.orderId = 'order-1';
      order.userId = 'user-1';
      orderRepository.findOne.mockResolvedValue(order);

      const result = await service.getOrder('order-1');
      expect(result).toBe(order);
    });
  });

  describe('getOrdersByUser', () => {
    it('should return list of orders for a user sorted by createdAt DESC', async () => {
      const order1 = new OrderEntity();
      order1.orderId = 'order-1';
      order1.userId = 'user-1';
      
      const order2 = new OrderEntity();
      order2.orderId = 'order-2';
      order2.userId = 'user-1';

      const mockFind = jest.fn().mockResolvedValue([order2, order1]);
      orderRepository.find = mockFind;

      const result = await service.getOrdersByUser('user-1');
      expect(result).toEqual([order2, order1]);
      expect(mockFind).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        order: { createdAt: 'DESC' },
      });
    });
  });
});
