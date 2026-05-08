FROM node:20-alpine AS builder
WORKDIR /app

# Copy root config
COPY package*.json turbo.json tsconfig.json ./

# Copy packages
COPY packages/types ./packages/types
COPY packages/database ./packages/database
COPY packages/redis ./packages/redis
COPY packages/common ./packages/common
COPY packages/config ./packages/config

# Copy this service
COPY apps/auth-service ./apps/auth-service

# Install all deps
RUN npm ci --workspace=apps/auth-service --workspace=packages/types --workspace=packages/database --workspace=packages/redis --workspace=packages/common --workspace=packages/config

# Generate Prisma client
RUN cd packages/database && npx prisma generate

# Build
RUN npm run build --workspace=apps/auth-service

# ────────────────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/apps/auth-service/dist ./dist
COPY --from=builder /app/apps/auth-service/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/prisma ./prisma

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nestjs && \
    chown -R nestjs:nodejs /app

USER nestjs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget -qO- http://localhost:3001/api/v1/auth/health || exit 1

CMD ["node", "dist/main"]
