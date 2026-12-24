//! Where files are kept: a private S3-compatible bucket, or a folder for local
//! work. A key includes the file's hash, so a stored file never changes and a
//! new version gets a new key.

use std::{path::Path as FilePath, sync::Arc};

use axum::body::Bytes;
use futures::{TryStreamExt, stream};
use object_store::{
    ObjectStore, ObjectStoreExt, aws::AmazonS3Builder, local::LocalFileSystem, memory::InMemory,
    path::Path,
};
use sha2::{Digest, Sha256};
use sqlx::PgPool;

use crate::ApiError;

const PARALLEL_MOVES: usize = 8;

pub struct Bucket {
    pub name: String,
    pub endpoint: String,
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
}

#[derive(Clone)]
pub struct Files(Arc<dyn ObjectStore>);

impl Files {
    /// The bucket is addressed as a subdomain of the endpoint, as Railway needs.
    pub fn in_bucket(bucket: Bucket) -> anyhow::Result<Self> {
        let (scheme, host) = bucket
            .endpoint
            .trim_end_matches('/')
            .split_once("://")
            .ok_or_else(|| anyhow::anyhow!("the bucket's endpoint is not a URL"))?;
        let store = AmazonS3Builder::new()
            .with_endpoint(format!("{scheme}://{}.{host}", bucket.name))
            .with_virtual_hosted_style_request(true)
            .with_allow_http(scheme == "http")
            .with_bucket_name(bucket.name)
            .with_region(bucket.region)
            .with_access_key_id(bucket.access_key_id)
            .with_secret_access_key(bucket.secret_access_key)
            .build()?;
        Ok(Self(Arc::new(store)))
    }

    pub fn in_folder(folder: &FilePath) -> anyhow::Result<Self> {
        std::fs::create_dir_all(folder)?;
        Ok(Self(Arc::new(LocalFileSystem::new_with_prefix(folder)?)))
    }

    /// For tests.
    pub fn in_memory() -> Self {
        Self(Arc::new(InMemory::new()))
    }

    pub(crate) async fn put(&self, key: &str, bytes: Bytes) -> Result<(), ApiError> {
        self.0.put(&Path::parse(key)?, bytes.into()).await?;
        Ok(())
    }

    pub(crate) async fn get(&self, key: &str) -> Result<Bytes, ApiError> {
        Ok(self.0.get(&Path::parse(key)?).await?.bytes().await?)
    }

    /// Removes files that the database no longer names. One that stays behind
    /// cannot be reached, so a failure is only logged.
    pub(crate) async fn delete(&self, keys: impl IntoIterator<Item = String>) {
        for key in keys {
            let deleted = match Path::parse(&key) {
                Ok(path) => self.0.delete(&path).await,
                Err(error) => Err(error.into()),
            };
            if let Err(error) = deleted {
                tracing::warn!(%key, %error, "could not delete a file");
            }
        }
    }

    /// Every key in the store, for tests.
    pub async fn keys(&self) -> anyhow::Result<Vec<String>> {
        let found = self.0.list(None).map_ok(|o| o.location.to_string());
        Ok(found.try_collect().await?)
    }
}

pub(crate) fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// `manuals/{id}/{folder}/{path}`, with the start of the hash before the extension.
pub(crate) fn key(manual_id: &str, folder: &str, path: &str, sha256: &str) -> String {
    let hash = &sha256[..16];
    let named = match path.rsplit_once('.') {
        Some((stem, extension)) if !extension.contains('/') => format!("{stem}.{hash}.{extension}"),
        _ => format!("{path}.{hash}"),
    };
    // Each part is escaped by itself, so an id cannot reach another folder.
    let parts = ["manuals", manual_id, folder].into_iter();
    Path::from_iter(parts.chain(named.split('/'))).to_string()
}

/// Copies files that are still in the database to the store.
pub async fn move_assets(pool: &PgPool, files: &Files) -> Result<(), ApiError> {
    let waiting: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT manual_id, path, sha256 FROM assets
         WHERE object_key IS NULL AND bytes IS NOT NULL",
    )
    .fetch_all(pool)
    .await?;
    if waiting.is_empty() {
        return Ok(());
    }
    let count = waiting.len();
    tracing::info!(count, "moving files to object storage");
    stream::iter(waiting.into_iter().map(Ok))
        .try_for_each_concurrent(PARALLEL_MOVES, |(manual_id, path, sha256)| async move {
            let bytes: Option<(Vec<u8>,)> = sqlx::query_as(
                "SELECT bytes FROM assets
                 WHERE manual_id = $1 AND path = $2 AND sha256 = $3 AND bytes IS NOT NULL",
            )
            .bind(&manual_id)
            .bind(&path)
            .bind(&sha256)
            .fetch_optional(pool)
            .await?;
            let Some((bytes,)) = bytes else {
                return Ok(());
            };
            let key = key(&manual_id, "assets", &path, &sha256);
            files.put(&key, bytes.into()).await?;
            sqlx::query(
                "UPDATE assets SET object_key = $4
                 WHERE manual_id = $1 AND path = $2 AND sha256 = $3",
            )
            .bind(&manual_id)
            .bind(&path)
            .bind(&sha256)
            .bind(&key)
            .execute(pool)
            .await?;
            Ok::<_, ApiError>(())
        })
        .await?;
    tracing::info!(count, "moved files to object storage");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::key;

    #[test]
    fn keys_stay_in_the_manuals_folder() {
        let hash = "0123456789abcdef0123";
        assert_eq!(
            key("tm-1", "assets", "pages/0001.webp", hash),
            "manuals/tm-1/assets/pages/0001.0123456789abcdef.webp"
        );
        for path in ["../../tm-2/a.png", "v1.2/drawing"] {
            let key = key("a/../b", "assets", path, hash);
            assert!(key.starts_with("manuals/a%2F..%2Fb/assets/"), "{key}");
            assert!(!key.split('/').any(|part| part == ".."), "{key}");
        }
    }
}
