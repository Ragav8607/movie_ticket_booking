import * as path from 'path';
import * as dotenv from 'dotenv';
import express, { Request, Response, NextFunction } from 'express';
import { createProxyMiddleware, Options } from 'http-proxy-middleware';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import * as jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const app = express();

// ============================================================
// SECURITY MIDDLEWARE
// ============================================================

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173').split(','),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key', 'X-Trace-Id'],
}));

// ============================================================
// RATE LIMITING
// ============================================================

const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: (req) => req.path === '/health',
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, error: 'Too many auth attempts, please try again in 15 minutes.' },
});

app.use(globalLimiter);

// ============================================================
// LOGGING
// ============================================================

morgan.token('trace-id', (req: any) => req.traceId || '-');
app.use(morgan(':method :url :status :res[content-length] - :response-time ms [:trace-id]'));

// ============================================================
// REQUEST ENRICHMENT
// ============================================================

app.use((req: any, _res: Response, next: NextFunction) => {
  req.traceId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  req.headers['x-trace-id'] = req.traceId;
  next();
});

// ============================================================
// JWT MIDDLEWARE
// ============================================================

const PUBLIC_PATHS = [
  '/api/v1/auth/signup',
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/auth/send-otp',
  '/api/v1/auth/verify-otp',
  '/api/v1/movies',
  '/api/v1/theaters',
  '/api/v1/shows',
  '/api/v1/search',
  '/api/v1/inventory/availability',
  '/health',
  '/docs',
  '/api/v1/payments/stripe/webhook',
];

function isPublicPath(path: string): boolean {
  if (path === '/' || path === '/favicon.ico') return true;
  if (path.endsWith('/health')) return true;
  return PUBLIC_PATHS.some((p) => path.startsWith(p));
}

function jwtMiddleware(req: any, res: Response, next: NextFunction) {
  if (isPublicPath(req.path)) return next();

  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, error: 'No authorization token provided' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'fallback-secret') as any;
    req.headers['x-user-id'] = payload.sub;
    req.headers['x-user-email'] = payload.email;
    req.headers['x-user-role'] = payload.role;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Invalid or expired token' });
  }
}

app.use(jwtMiddleware);

// ============================================================
// ROOT HELPERS
// ============================================================

app.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'api-gateway',
    message: 'API Gateway is running. Open the frontend at http://localhost:5173 or API docs at /docs.',
    frontend: 'http://localhost:5173',
    docs: '/docs',
    health: '/health',
  });
});

app.get('/favicon.ico', (_req, res) => res.status(204).end());

// ============================================================
// SERVICE PROXY CONFIGURATION
// ============================================================

const SERVICES = {
  auth:        process.env.AUTH_SERVICE_URL        || 'http://localhost:3001',
  user:        process.env.USER_SERVICE_URL        || 'http://localhost:3002',
  movie:       process.env.MOVIE_SERVICE_URL       || 'http://localhost:3003',
  theater:     process.env.THEATER_SERVICE_URL     || 'http://localhost:3004',
  show:        process.env.SHOW_SERVICE_URL        || 'http://localhost:3005',
  inventory:   process.env.INVENTORY_SERVICE_URL   || 'http://localhost:3006',
  booking:     process.env.BOOKING_SERVICE_URL     || 'http://localhost:3007',
  payment:     process.env.PAYMENT_SERVICE_URL     || 'http://localhost:3008',
  search:      process.env.SEARCH_SERVICE_URL      || 'http://localhost:3011',
  analytics:   process.env.ANALYTICS_SERVICE_URL   || 'http://localhost:3012',
};

function proxyOptions(target: string): Options {
  return {
    target,
    changeOrigin: true,
    pathRewrite: (_path, req: any) => req.originalUrl,
    on: {
      error: (err: any, _req: any, res: any) => {
        console.error(`[Gateway] Proxy error to ${target}:`, err.message);
        res.status(502).json({ success: false, error: 'Service temporarily unavailable' });
      },
    },
  };
}

// Apply auth rate limiter
app.use('/api/v1/auth/signup', authLimiter);
app.use('/api/v1/auth/login', authLimiter);

// Route definitions
app.use('/api/v1/auth',       createProxyMiddleware(proxyOptions(SERVICES.auth)));
app.use('/api/v1/users',      createProxyMiddleware(proxyOptions(SERVICES.user)));
app.use('/api/v1/movies',     createProxyMiddleware(proxyOptions(SERVICES.movie)));
app.use('/api/v1/theaters',   createProxyMiddleware(proxyOptions(SERVICES.theater)));
app.use('/api/v1/shows',      createProxyMiddleware(proxyOptions(SERVICES.show)));
app.use('/api/v1/inventory',  createProxyMiddleware(proxyOptions(SERVICES.inventory)));
app.use('/api/v1/bookings',   createProxyMiddleware(proxyOptions(SERVICES.booking)));
app.use('/api/v1/payments',   createProxyMiddleware(proxyOptions(SERVICES.payment)));
app.use('/api/v1/search',     createProxyMiddleware(proxyOptions(SERVICES.search)));
app.use('/api/v1/analytics',  createProxyMiddleware(proxyOptions(SERVICES.analytics)));

// ============================================================
// SWAGGER AGGREGATOR DOCS
// ============================================================

const gatewaySwagger = {
  openapi: '3.0.0',
  info: {
    title: 'Movie Ticket Booking — API Gateway',
    version: '1.0.0',
    description: 'Unified API Gateway for all microservices',
  },
  servers: [{ url: '/api/v1', description: 'Development' }],
  tags: [
    { name: 'auth', description: 'Authentication (→ auth-service:3001)' },
    { name: 'users', description: 'User management (→ user-service:3002)' },
    { name: 'movies', description: 'Movie catalog (→ movie-service:3003)' },
    { name: 'theaters', description: 'Theater management (→ theater-service:3004)' },
    { name: 'shows', description: 'Show scheduling (→ show-service:3005)' },
    { name: 'inventory', description: 'Seat locking (→ inventory-service:3006)' },
    { name: 'bookings', description: 'Booking lifecycle (→ booking-service:3007)' },
    { name: 'payments', description: 'Payments (→ payment-service:3008)' },
    { name: 'search', description: 'Search (→ search-service:3011)' },
    { name: 'analytics', description: 'Analytics (→ analytics-service:3012)' },
  ],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  security: [{ bearerAuth: [] }],
};

app.use('/docs', swaggerUi.serve, swaggerUi.setup(gatewaySwagger as any));

// ============================================================
// HEALTH CHECK
// ============================================================

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'api-gateway',
    timestamp: new Date().toISOString(),
    services: SERVICES,
  });
});

// ============================================================
// 404 HANDLER
// ============================================================

app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

// ============================================================
// START SERVER
// ============================================================

const port = parseInt(process.env.API_GATEWAY_PORT || '3000');
app.listen(port, () => {
  console.log(`[Gateway] API Gateway running on http://localhost:${port}`);
  console.log(`[Gateway] Swagger docs at http://localhost:${port}/docs`);
  console.log('[Gateway] Service routes:');
  const routeLabels: Record<keyof typeof SERVICES, string> = {
    auth: 'auth',
    user: 'users',
    movie: 'movies',
    theater: 'theaters',
    show: 'shows',
    inventory: 'inventory',
    booking: 'bookings',
    payment: 'payments',
    search: 'search',
    analytics: 'analytics',
  };
  Object.entries(SERVICES).forEach(([name, url]) => {
    console.log(`  /api/v1/${routeLabels[name as keyof typeof SERVICES]} → ${url}`);
  });
});

export default app;
