import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PortfolioEntity } from './entities/portfolio.entity';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(PortfolioEntity)
    private readonly portfolioRepository: Repository<PortfolioEntity>,
  ) {}

  async onApplicationBootstrap() {
    this.logger.log('Checking and seeding portfolios...');
    const users = [
      { userId: 'user-001', username: 'Alice', cash: 100000.0 },
      { userId: 'user-002', username: 'Bob', cash: 50000.0 },
      { userId: 'user-003', username: 'Charlie', cash: 10000.0 },
    ];

    for (const user of users) {
      const exists = await this.portfolioRepository.findOne({
        where: { userId: user.userId },
      });
      if (!exists) {
        const newPortfolio = this.portfolioRepository.create(user);
        await this.portfolioRepository.save(newPortfolio);
        this.logger.log(`Seeded portfolio for ${user.username} (${user.userId})`);
      }
    }
    this.logger.log('Portfolio seeding checked.');
  }
}
