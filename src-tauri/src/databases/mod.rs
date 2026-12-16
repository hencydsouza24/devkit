//! Back up, restore and copy databases described by recipe files.
#![allow(dead_code)] // until the commands land
mod recipe;
mod runner;
mod secrets;
mod store;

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
