import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';

    const existing = buckets.get(clientIp) ?? { timestamps: [] };
    const cutoff = now - options.windowMs;
    existing.timestamps = existing.timestamps.filter((ts) => ts > cutoff);

    if (existing.timestamps.length >= options.max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.timestamps[0] + options.windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    existing.timestamps.push(now);
    buckets.set(clientIp, existing);

    if (buckets.size > 1000) {
      for (const [key, value] of buckets.entries()) {
        if (value.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(key);
        }
      }
    }

    next();
  };
}
