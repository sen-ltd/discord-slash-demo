# syntax=docker/dockerfile:1.6

# --- builder: install all deps (incl. dev), compile TS ----------------------
FROM node:20-alpine AS builder

WORKDIR /build

COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund

COPY tsconfig.json vitest.config.ts ./
COPY src ./src
COPY tests ./tests

RUN npm run build

# --- runtime: production deps only + compiled JS ----------------------------
FROM node:20-alpine AS runtime

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund \
    && npm cache clean --force \
    && rm -rf /root/.npm

COPY --from=builder /build/dist ./dist
COPY LICENSE ./

RUN addgroup -S app && adduser -S app -G app \
    && chown -R app:app /app
USER app

ENV NODE_ENV=production
ENV PORT=8000
ENV HOST=0.0.0.0

EXPOSE 8000

CMD ["node", "dist/main.js"]
