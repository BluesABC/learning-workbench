FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
FROM base AS build
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci && npm cache clean --force
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build BETTER_AUTH_SECRET=build-placeholder-secret-32-characters BETTER_AUTH_URL=http://localhost:3000 npm run build && rm -rf /app/.next/cache
RUN npm prune --omit=dev --ignore-scripts

FROM base AS runtime
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --chown=node:node package*.json tsconfig.json next.config.ts ./
COPY --chown=node:node public ./public
COPY --chown=node:node server ./server
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node src ./src
COPY --from=build --chown=node:node /app/prisma ./prisma
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "start"]
