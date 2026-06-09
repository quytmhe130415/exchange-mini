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
      this.logger.error('Redis client error', err);
    });

    await this.client.connect();
    this.logger.log('Connected to Redis successfully on port 6380');
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.disconnect();
      this.logger.log('Disconnected from Redis');
    }
  }

  // Lấy dữ liệu dạng string
  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (err) {
      this.logger.error(`Failed to get key ${key}`, err);
      return null;
    }
  }

  // Lưu dữ liệu có thời hạn sống (TTL tính bằng giây)
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds) {
        await this.client.set(key, value, {
          EX: ttlSeconds,
        });
      } else {
        await this.client.set(key, value);
      }
    } catch (err) {
      this.logger.error(`Failed to set key ${key}`, err);
    }
  }

  // Đặt khóa chống trùng lặp (Idempotency Lock)
  // NX: Only set if not exists, PX: expiry time in milliseconds
  async setLock(key: string, ttlMs: number): Promise<boolean> {
    try {
      const result = await this.client.set(key, 'locked', {
        NX: true,
        PX: ttlMs,
      });
      return result === 'OK';
    } catch (err) {
      this.logger.error(`Failed to set lock for key ${key}`, err);
      return false; // Mặc định trả về false để an toàn (coi như lock bị trùng hoặc lỗi hệ thống)
    }
  }
}
