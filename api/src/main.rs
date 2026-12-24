use std::net::{Ipv4Addr, Ipv6Addr};

use anyhow::Context;
use foldout_api::{AppState, Bucket, Files, move_assets, router, update_index};
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,rmcp=warn".into()),
        )
        .init();

    let database_url = std::env::var("DATABASE_URL").context("DATABASE_URL is not set")?;
    let port: u16 = match std::env::var("PORT") {
        Ok(port) => port.parse().context("PORT is not a port number")?,
        Err(_) => 8080,
    };
    let ingest_token = std::env::var("INGEST_TOKEN").ok().filter(|t| !t.is_empty());
    if ingest_token.is_none() {
        tracing::warn!("INGEST_TOKEN is not set, so ingest is turned off");
    }

    let web_url = std::env::var("WEB_URL").ok().filter(|u| !u.is_empty());

    let files = files().context("file storage is not set up")?;

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&database_url)
        .await
        .context("could not connect to Postgres")?;
    sqlx::migrate!()
        .run(&pool)
        .await
        .context("migrations failed")?;
    update_index(&pool)
        .await
        .context("could not update the search index")?;

    move_assets(&pool, &files)
        .await
        .context("could not move files to object storage")?;

    // Railway's private network is IPv6; this address also accepts IPv4. Some
    // containers have no IPv6 at all.
    let listener = match TcpListener::bind((Ipv6Addr::UNSPECIFIED, port)).await {
        Ok(listener) => listener,
        Err(_) => TcpListener::bind((Ipv4Addr::UNSPECIFIED, port)).await?,
    };
    tracing::info!(port, "listening");
    let state = AppState::new(pool, files, ingest_token).with_web_url(web_url);
    axum::serve(listener, router(state))
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

/// A folder if FILES_DIR is set, and otherwise a bucket.
fn files() -> anyhow::Result<Files> {
    if let Some(folder) = std::env::var_os("FILES_DIR").filter(|f| !f.is_empty()) {
        return Files::in_folder(folder.as_ref());
    }
    let var = |name: &'static str| {
        std::env::var(name).with_context(|| format!("neither FILES_DIR nor {name} is set"))
    };
    Files::in_bucket(Bucket {
        name: var("BUCKET_NAME")?,
        endpoint: var("BUCKET_ENDPOINT")?,
        region: var("BUCKET_REGION")?,
        access_key_id: var("BUCKET_ACCESS_KEY_ID")?,
        secret_access_key: var("BUCKET_SECRET_ACCESS_KEY")?,
    })
}

async fn shutdown() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut terminate = signal(SignalKind::terminate()).expect("SIGTERM handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate.recv() => {}
    }
}
