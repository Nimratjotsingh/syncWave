# syntax=docker/dockerfile:1

# Build context is the repository root (see docker/docker-compose.yml), because
# the image contains both the API (backend/) and the website (website/).

# ---------- dependencies (includes dev deps for the build) ----------
FROM node:24-alpine AS deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci

# ---------- compile TypeScript ----------
FROM node:24-alpine AS build
WORKDIR /app/backend
COPY --from=deps /app/backend/node_modules ./node_modules
COPY backend/package.json backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# ---------- production dependencies only ----------
FROM node:24-alpine AS prod-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---------- runtime ----------
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4000 \
    UPLOAD_DIR=/app/uploads
WORKDIR /app/backend

RUN addgroup -S syncwave && adduser -S syncwave -G syncwave

COPY --from=prod-deps /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./
COPY website /app/website

RUN mkdir -p /app/uploads /app/website/data /app/website/public/uploads \
    && chown -R syncwave:syncwave /app
USER syncwave

EXPOSE 4000
VOLUME ["/app/uploads", "/app/website/data", "/app/website/public/uploads"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]
