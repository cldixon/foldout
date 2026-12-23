use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use sha2::{Digest, Sha256};

use crate::{AppState, error::ApiError};

const ALLOWED_TYPES: [&str; 5] = [
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/svg+xml",
    "application/pdf",
];

/// Accepts only the files that the ingested manual names as public.
pub async fn put_asset(
    State(state): State<AppState>,
    Path((manual_id, path)): Path<(String, String)>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    state.authorize_ingest(&headers)?;
    let content_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .filter(|t| ALLOWED_TYPES.contains(t))
        .ok_or_else(|| {
            ApiError::Invalid(format!("content type must be one of {ALLOWED_TYPES:?}"))
        })?;
    let sha256: String = Sha256::digest(&body)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();

    let saved = sqlx::query(
        "INSERT INTO assets (manual_id, path, content_type, sha256, bytes)
         SELECT id, $2, $3, $4, $5 FROM manuals WHERE id = $1 AND $2 = ANY (asset_paths)
         ON CONFLICT (manual_id, path) DO UPDATE SET
             content_type = excluded.content_type, sha256 = excluded.sha256, bytes = excluded.bytes",
    )
    .bind(manual_id)
    .bind(path)
    .bind(content_type)
    .bind(sha256)
    .bind(&body[..])
    .execute(&state.pool)
    .await?;
    if saved.rows_affected() == 0 {
        return Err(ApiError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_asset(
    State(state): State<AppState>,
    Path((manual_id, path)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    // The bytes are read only when the client's copy is out of date.
    let known = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim_start_matches("W/").trim_matches('"'));
    let (content_type, sha256, bytes): (String, String, Option<Vec<u8>>) = sqlx::query_as(
        "SELECT a.content_type, a.sha256, CASE WHEN a.sha256 IS DISTINCT FROM $3 THEN a.bytes END
         FROM assets a JOIN manuals m ON m.id = a.manual_id AND m.visibility = 'public'
         WHERE a.manual_id = $1 AND a.path = $2",
    )
    .bind(manual_id)
    .bind(path)
    .bind(known)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound)?;

    let common = [
        (header::ETAG, format!("\"{sha256}\"")),
        (header::CACHE_CONTROL, "public, max-age=300".to_owned()),
    ];
    Ok(match bytes {
        None => (StatusCode::NOT_MODIFIED, common).into_response(),
        Some(bytes) => (
            common,
            [
                (header::CONTENT_TYPE, content_type.as_str()),
                (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
                // An SVG opened on its own must not run scripts.
                (
                    header::CONTENT_SECURITY_POLICY,
                    "sandbox; default-src 'none'; style-src 'unsafe-inline'",
                ),
            ],
            bytes,
        )
            .into_response(),
    })
}
