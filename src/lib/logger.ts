import pino from 'pino';
import { env } from '../config/env.js';

const usePretty = process.env.NODE_ENV !== 'production';

const transport = usePretty
  ? pino.transport({
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    })
  : undefined;

export const logger = pino(
  {
    level: env.LOG_LEVEL,
    base: undefined,
  },
  transport,
);
