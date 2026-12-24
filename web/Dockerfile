FROM oven/bun:1.4-slim AS build
WORKDIR /app
COPY package.json bun.lock .npmrc ./
# The workspace packages that the install links.
COPY packages/design-system/package.json packages/design-system/
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
RUN bun --bun run build

FROM oven/bun:1.4-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/build ./build
USER bun
CMD ["bun", "build/index.js"]
