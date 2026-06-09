import { CanActivate, ExecutionContext, Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redisService: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    
    // Thử lấy userId từ body, nếu không có thì lấy IP
    const userId = request.body?.userId || request.ip || 'anonymous';
    const key = `rate:limit:order:${userId}`;

    const currentCount = await this.redisService.incr(key);

    if (currentCount === 1) {
      // Thiết lập thời gian hết hạn là 1 giây
      await this.redisService.expire(key, 1);
    }

    if (currentCount > 5) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too Many Requests. Rate limit exceeded (Max 5 orders/second).',
          error: 'Too Many Requests',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
