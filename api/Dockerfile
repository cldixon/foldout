FROM rust:1.97-slim-trixie AS build
WORKDIR /app
# Build the dependencies on their own first, so that Docker can cache them.
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && touch src/lib.rs \
    && cargo build --release --locked && rm -r src
COPY src ./src
COPY migrations ./migrations
COPY views ./views
RUN touch src/main.rs src/lib.rs && cargo build --release --locked

FROM debian:trixie-slim
# The bucket is reached over HTTPS.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/target/release/foldout-api /usr/local/bin/foldout-api
USER nobody
CMD ["foldout-api"]
