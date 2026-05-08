FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json turbo.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/database ./packages/database
COPY packages/redis ./packages/redis
COPY packages/kafka ./packages/kafka
COPY packages/common ./packages/common
COPY packages/config ./packages/config
COPY apps/inventory-service ./apps/inventory-service
RUN npm ci --workspace=apps/inventory-service --workspace=packages/types --workspace=packages/database --workspace=packages/redis --workspace=packages/kafka --workspace=packages/common --workspace=packages/config
RUN cd packages/database && npx prisma generate
RUN npm run build --workspace=apps/inventory-service

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/inventory-service/dist ./dist
COPY --from=builder /app/apps/inventory-service/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/prisma ./prisma
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nestjs
USER nestjs
EXPOSE 3006
HEALTHCHECK --interval=30s --timeout=10s CMD wget -qO- http://localhost:3006/api/v1/inventory/health || exit 1
CMD ["node", "dist/main"]
