mod assets;
mod connections;
mod error;
mod files;
mod identifiers;
mod index;
mod ingest;
mod mcp;
mod read;
mod search;
mod tokens;
mod views;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, header},
    routing::{get, post, put},
};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    trace::TraceLayer,
};

pub use error::ApiError;
pub use files::{Bucket, Files};
pub use index::update as update_index;

/// The tenant that owns the content of every public manual.
pub(crate) const OPEN_LIBRARY: &str = "open_library";

const MAX_INGEST_BYTES: usize = 200 * 1024 * 1024;
const MAX_ASSET_BYTES: usize = 50 * 1024 * 1024;

#[derive(Clone)]
pub struct AppState {
    pub(crate) pool: PgPool,
    pub(crate) files: Files,
    ingest_token_hash: Option<[u8; 32]>,
    /// Where the website is, for links to it.
    pub(crate) web_url: Option<String>,
}

impl AppState {
    pub fn new(pool: PgPool, files: Files, ingest_token: Option<String>) -> Self {
        Self {
            pool,
            files,
            ingest_token_hash: ingest_token.map(|t| Sha256::digest(t.as_bytes()).into()),
            web_url: None,
        }
    }

    pub fn with_web_url(mut self, url: Option<String>) -> Self {
        self.web_url = url.map(|u| u.trim_end_matches('/').to_owned());
        self
    }

    /// Hashes are compared, so timing reveals nothing useful about the token.
    pub(crate) fn authorize_ingest(&self, headers: &HeaderMap) -> Result<(), ApiError> {
        let given = headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .map(|t| <[u8; 32]>::from(Sha256::digest(t.as_bytes())));
        match (self.ingest_token_hash, given) {
            (Some(expected), Some(given)) if expected == given => Ok(()),
            _ => Err(ApiError::Unauthorized),
        }
    }
}

pub fn router(state: AppState) -> Router {
    let public = Router::new()
        .route("/v1/manuals", get(read::list_manuals))
        .route("/v1/manuals/{id}", get(read::get_manual))
        .route("/v1/manuals/{id}/blocks", get(read::list_blocks))
        .route(
            "/v1/manuals/{id}/figures/{figure}/sheets/{sheet}",
            get(read::get_figure_sheet),
        )
        .route("/v1/blocks/{id}", get(read::get_block))
        .route("/v1/search", get(search::search))
        .route("/v1/parts/{number}", get(search::resolve_part))
        .route("/v1/parts/{number}/close", get(search::close_parts))
        .route("/v1/connections/parts", get(connections::common_parts))
        .route(
            "/v1/connections/publications",
            get(connections::cited_publications),
        );

    let ingest = Router::new()
        .route("/v1/ingest", post(ingest::ingest))
        .route("/v1/manuals/{id}/source", put(assets::put_source))
        .layer(DefaultBodyLimit::max(MAX_INGEST_BYTES));

    let assets = Router::new()
        .route(
            "/v1/manuals/{id}/assets/{*path}",
            get(assets::get_asset).put(assets::put_asset),
        )
        .layer(DefaultBodyLimit::max(MAX_ASSET_BYTES));

    Router::new()
        .route("/healthz", get(health))
        .merge(public)
        .merge(ingest)
        .merge(assets)
        .route_service("/mcp", mcp::service(state.clone()))
        .layer(CompressionLayer::new())
        .layer(CorsLayer::new().allow_origin(Any))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn health(State(state): State<AppState>) -> Result<Json<serde_json::Value>, ApiError> {
    sqlx::query("SELECT 1").execute(&state.pool).await?;
    Ok(Json(serde_json::json!({ "status": "ok" })))
}
