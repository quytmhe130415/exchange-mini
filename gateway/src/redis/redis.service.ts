import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createClient, RedisClientType } from 'redis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: RedisClientType;

  async onModuleInit() {
    this.client = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6380',
    });

    this.client.on('error', (err) => {
      this.logger.error('Redis client error (Gateway)', err);
    });

    await this.client.connect();

    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6380';
    this.logger.log(`Connected to Redis successfully using: ${redisUrl} (Gateway)`);
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.disconnect();
      this.logger.log('Disconnected from Redis (Gateway)');
    }
  }

  // Tăng giá trị của key lên 1
  async incr(key: string): Promise<number> {
    try {
      return await this.client.incr(key);
    } catch (err) {
      this.logger.error(`Failed to incr key ${key}`, err);
      return 0;
    }
  }

  // Đặt TTL cho key (giây)
  async expire(key: string, seconds: number): Promise<boolean> {
    try {
      return await this.client.expire(key, seconds);
    } catch (err) {
      this.logger.error(`Failed to expire key ${key}`, err);
      return false;
    }
  }
}
