FROM node:20-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm

# Copy package configs
COPY package.json pnpm-workspace.yaml ./
COPY gateway/package.json ./gateway/

# Install dependencies
RUN pnpm install --filter api-gateway

# Copy source code and proto definitions
COPY gateway/ ./gateway/
COPY proto/ ./proto/

# Build NestJS
RUN pnpm --filter api-gateway build

# Production Runner
FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm

COPY package.json pnpm-workspace.yaml ./
COPY gateway/package.json ./gateway/
COPY proto/ ./proto/

# Install only production dependencies
RUN pnpm install --filter api-gateway --prod

# Copy build artifacts
COPY --from=builder /app/gateway/dist ./gateway/dist

EXPOSE 3000
ENV PORT=3000
CMD ["node", "gateway/dist/main"]
