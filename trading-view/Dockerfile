FROM node:20-alpine AS builder
WORKDIR /app

RUN npm install -g pnpm

# Copy package configs
COPY package.json pnpm-workspace.yaml ./
COPY trading-view/package.json ./trading-view/

# Install dependencies
RUN pnpm install --filter trading-view

# Copy source code
COPY trading-view/ ./trading-view/

# Build React app with build-time env vars
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL

RUN pnpm --filter trading-view build

# Serve with Nginx
FROM nginx:alpine
COPY --from=builder /app/trading-view/dist /usr/share/nginx/html

# Inline Nginx configuration to support SPA client-side routing
RUN echo 'server { \
    listen 80; \
    location / { \
        root /usr/share/nginx/html; \
        index index.html index.htm; \
        try_files $uri $uri/ /index.html; \
    } \
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
