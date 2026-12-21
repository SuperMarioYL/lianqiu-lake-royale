# All locked dependencies are JavaScript. Install once on the builder for both architectures.
FROM --platform=$BUILDPLATFORM node:22-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM dependencies AS world
COPY tools/build-world.js ./tools/
COPY public/ ./public/
RUN node tools/build-world.js

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY server/ ./server/
COPY --from=world /app/public ./public/
COPY docs/ ./docs/
USER 1000:1000
EXPOSE 4173
CMD ["node", "server/index.js"]
