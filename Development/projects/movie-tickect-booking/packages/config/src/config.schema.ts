import * as Joi from 'joi';

export const baseValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  DATABASE_URL: Joi.string().required(),
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),
  KAFKA_BROKERS: Joi.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: Joi.string().default('movie-ticket-booking'),
  KAFKA_GROUP_ID: Joi.string().default('movie-ticket-group'),
  JWT_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
});

export const authValidationSchema = baseValidationSchema.keys({
  AUTH_SERVICE_PORT: Joi.number().default(3001),
  BCRYPT_ROUNDS: Joi.number().default(12),
  OTP_TTL_SECONDS: Joi.number().default(300),
});

export const inventoryValidationSchema = baseValidationSchema.keys({
  INVENTORY_SERVICE_PORT: Joi.number().default(3006),
  SEAT_LOCK_TTL_SECONDS: Joi.number().default(600),
});

export const paymentValidationSchema = baseValidationSchema.keys({
  PAYMENT_SERVICE_PORT: Joi.number().default(3008),
  RAZORPAY_KEY_ID: Joi.string().optional(),
  RAZORPAY_KEY_SECRET: Joi.string().optional(),
  STRIPE_SECRET_KEY: Joi.string().optional(),
  STRIPE_WEBHOOK_SECRET: Joi.string().optional(),
});

export function getServiceConfig(serviceName: string) {
  return {
    database: {
      url: process.env.DATABASE_URL,
    },
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    kafka: {
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
      clientId: `${serviceName}-${process.env.KAFKA_CLIENT_ID || 'movie-ticket-booking'}`,
      groupId: process.env.KAFKA_GROUP_ID || 'movie-ticket-group',
    },
    jwt: {
      secret: process.env.JWT_SECRET || 'fallback-secret',
      refreshSecret: process.env.JWT_REFRESH_SECRET || 'fallback-refresh-secret',
      expiresIn: process.env.JWT_EXPIRES_IN || '15m',
      refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    },
    cors: {
      origins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
    },
  };
}
