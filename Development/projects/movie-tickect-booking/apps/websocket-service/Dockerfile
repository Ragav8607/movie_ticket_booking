FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json turbo.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/redis ./packages/redis
COPY packages/kafka ./packages/kafka
COPY apps/websocket-service ./apps/websocket-service
RUN npm ci --workspace=apps/websocket-service --workspace=packages/types --workspace=packages/redis --workspace=packages/kafka
RUN npm run build --workspace=apps/websocket-service
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/websocket-service/dist ./dist
COPY --from=builder /app/apps/websocket-service/package.json ./
COPY --from=builder /app/node_modules ./node_modules
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nestjs
USER nestjs
EXPOSE 3010
CMD ["node", "dist/main"]
