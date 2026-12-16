//! Back up, restore and copy databases described by recipe files.
#![allow(dead_code)] // until scheduling lands
pub mod commands;
mod recipe;
mod runner;
mod secrets;
mod store;

// Tauri sends a command's error to the webview as this string.
impl serde::Serialize for Error {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Invalid(String),
    #[error("this job is already running")]
    Busy,
    #[error("cancelled")]
    Cancelled,
    #[error("{0}")]
    Failed(String),
}
