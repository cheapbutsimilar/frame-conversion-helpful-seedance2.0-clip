use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FavoriteFolder {
    pub id: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct FavoritesStore {
    pub favorites: Vec<FavoriteFolder>,
}

impl FavoritesStore {
    fn storage_path() -> PathBuf {
        let dir = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("glass-explorer");
        fs::create_dir_all(&dir).ok();
        dir.join("favorites.json")
    }

    pub fn load() -> Self {
        let path = Self::storage_path();
        if path.exists() {
            let data = fs::read_to_string(&path).unwrap_or_default();
            serde_json::from_str(&data).unwrap_or(Self {
                favorites: Vec::new(),
            })
        } else {
            Self {
                favorites: Vec::new(),
            }
        }
    }

    fn save(&self) -> Result<(), String> {
        let path = Self::storage_path();
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        fs::write(path, json).map_err(|e| format!("Failed to save favorites: {}", e))
    }

    pub fn add(&mut self, folder_path: &str) -> Result<(), String> {
        let path = PathBuf::from(folder_path);
        if !path.is_dir() {
            return Err(format!("Not a valid directory: {}", folder_path));
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| folder_path.to_string());

        // Prevent duplicates
        if self.favorites.iter().any(|f| f.path == folder_path) {
            return Ok(());
        }

        let id = format!("{:x}", md5_simple(folder_path));
        self.favorites.push(FavoriteFolder {
            id,
            name,
            path: folder_path.to_string(),
        });
        self.save()
    }

    pub fn remove(&mut self, id: &str) -> Result<(), String> {
        self.favorites.retain(|f| f.id != id);
        self.save()
    }

    pub fn reorder(&mut self, ids: &[String]) -> Result<(), String> {
        let mut reordered = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(f) = self.favorites.iter().find(|f| &f.id == id) {
                reordered.push(f.clone());
            }
        }
        self.favorites = reordered;
        self.save()
    }
}

/// Simple hash for generating IDs (not cryptographic)
fn md5_simple(input: &str) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in input.bytes() {
        hash ^= byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}
