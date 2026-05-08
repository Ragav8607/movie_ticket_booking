FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json turbo.json tsconfig.json ./
COPY packages/types ./packages/types
COPY apps/api-gateway ./apps/api-gateway
RUN npm ci --workspace=apps/api-gateway --workspace=packages/types
RUN npm run build --workspace=apps/api-gateway

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/api-gateway/dist ./dist
COPY --from=builder /app/apps/api-gateway/package.json ./
COPY --from=builder /app/node_modules ./node_modules
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 gateway
USER gateway
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node", "dist/main"]
