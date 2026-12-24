use crate::{
    AppState,
    error::ApiError,
    files::{key, sha256},
};
use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};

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
    let sha256 = sha256(&body);

    let stored: Option<(Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT a.content_type, a.sha256, a.object_key
         FROM manuals m LEFT JOIN assets a ON a.manual_id = m.id AND a.path = $2
         WHERE m.id = $1 AND $2 = ANY (m.asset_paths)",
    )
    .bind(&manual_id)
    .bind(&path)
    .fetch_optional(&state.pool)
    .await?;
    let (old_type, old_sha256, old_key) = stored.ok_or(ApiError::NotFound)?;
    let same_file = old_sha256.as_ref() == Some(&sha256) && old_key.is_some();
    if same_file && old_type.as_deref() == Some(content_type) {
        return Ok(StatusCode::NO_CONTENT);
    }

    let key = key(&manual_id, "assets", &path, &sha256);
    state.files.put(&key, body).await?;
    let saved = sqlx::query(
        "INSERT INTO assets (manual_id, path, content_type, sha256, object_key)
         SELECT id, $2, $3, $4, $5 FROM manuals WHERE id = $1 AND $2 = ANY (asset_paths)
         ON CONFLICT (manual_id, path) DO UPDATE SET
             content_type = excluded.content_type, sha256 = excluded.sha256,
             object_key = excluded.object_key, bytes = NULL",
    )
    .bind(manual_id)
    .bind(path)
    .bind(content_type)
    .bind(sha256)
    .bind(&key)
    .execute(&state.pool)
    .await?;
    if saved.rows_affected() == 0 {
        state.files.delete([key]).await;
        return Err(ApiError::NotFound);
    }
    state.files.delete(old_key.filter(|old| *old != key)).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Keeps a manual's original PDF. It is never served, because it can hold pages
/// that the library withholds.
pub async fn put_source(
    State(state): State<AppState>,
    Path(manual_id): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    state.authorize_ingest(&headers)?;
    let sha256 = sha256(&body);
    let (expected, old_key): (Option<String>, Option<String>) = sqlx::query_as(
        "SELECT m.document #>> '{source,sha256}', f.object_key
         FROM manuals m LEFT JOIN manual_files f ON f.manual_id = m.id AND f.kind = 'source'
         WHERE m.id = $1",
    )
    .bind(&manual_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound)?;
    if expected.as_ref() != Some(&sha256) {
        return Err(ApiError::Invalid(format!(
            "{manual_id} was not read from this file (sha256 {sha256})"
        )));
    }

    let key = key(&manual_id, "source", "original.pdf", &sha256);
    if old_key.as_ref() == Some(&key) {
        return Ok(StatusCode::NO_CONTENT);
    }
    state.files.put(&key, body).await?;
    sqlx::query(SAVE_FILE)
        .bind(manual_id)
        .bind("source")
        .bind(sha256)
        .bind(&key)
        .execute(&state.pool)
        .await?;
    state.files.delete(old_key).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Records a file that is kept but not served.
pub const SAVE_FILE: &str = "
    INSERT INTO manual_files (manual_id, kind, sha256, object_key) VALUES ($1, $2, $3, $4)
    ON CONFLICT (manual_id, kind) DO UPDATE SET
        sha256 = excluded.sha256, object_key = excluded.object_key, stored_at = now()";

pub async fn get_asset(
    State(state): State<AppState>,
    Path((manual_id, path)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    let known = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim_start_matches("W/").trim_matches('"'));
    let (content_type, sha256, key): (String, String, String) = sqlx::query_as(
        "SELECT a.content_type, a.sha256, a.object_key
         FROM assets a JOIN manuals m ON m.id = a.manual_id AND m.visibility = 'public'
         WHERE a.manual_id = $1 AND a.path = $2 AND a.object_key IS NOT NULL",
    )
    .bind(manual_id)
    .bind(path)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound)?;

    let common = [
        (header::ETAG, format!("\"{sha256}\"")),
        (header::CACHE_CONTROL, "public, max-age=300".to_owned()),
    ];
    if known == Some(&*sha256) {
        return Ok((StatusCode::NOT_MODIFIED, common).into_response());
    }
    let bytes = state.files.get(&key).await?;
    Ok((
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
        .into_response())
}
