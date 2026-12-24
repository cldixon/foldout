# Build from the repository's root, because the bundles are in /pipeline.
FROM oven/bun:1.4-slim
WORKDIR /app
COPY loader/load.ts loader/
COPY pipeline/bundles pipeline/bundles
USER bun
CMD ["bun", "loader/load.ts"]
