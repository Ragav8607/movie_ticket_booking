FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json turbo.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/common ./packages/common
COPY apps/search-service ./apps/search-service
RUN npm ci --workspace=apps/search-service --workspace=packages/types --workspace=packages/common
RUN npm run build --workspace=apps/search-service
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/search-service/dist ./dist
COPY --from=builder /app/apps/search-service/package.json ./
COPY --from=builder /app/node_modules ./node_modules
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nestjs
USER nestjs
EXPOSE 3011
HEALTHCHECK --interval=30s CMD wget -qO- http://localhost:3011/api/v1/search/health || exit 1
CMD ["node", "dist/main"]
