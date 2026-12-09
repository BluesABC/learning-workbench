FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci && npm cache clean --force
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build BETTER_AUTH_SECRET=build-placeholder-secret-32-characters BETTER_AUTH_URL=http://localhost:3000 npm run build && rm -rf /app/.next/cache
RUN chown -R node:node .next
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "start"]
