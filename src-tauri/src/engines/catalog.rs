//! Pinned downloads. Changing a version means changing its SHA-256 with it.

pub struct File {
    pub url: &'static str,
    pub sha256: &'static str,
    /// Where the file sits inside the zip; `None` when the download is the file itself.
    pub zip_member: Option<&'static str>,
    pub name: &'static str,
    pub executable: bool,
}

pub struct Engine {
    pub id: &'static str,
    pub files: &'static [File],
}

pub const ENGINES: &[Engine] = &[
    Engine {
        id: "ffmpeg",
        files: &[
            File {
                url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1783011502_8.1.2/ffmpeg.zip",
                sha256: "ef1aa60006c7b77ce170c1608c08d8e4ba1c30c5746f2ac986ded932d0ac2c3c",
                zip_member: Some("ffmpeg"),
                name: "ffmpeg",
                executable: true,
            },
            File {
                url: "https://ffmpeg.martin-riedl.de/download/macos/arm64/1783011502_8.1.2/ffprobe.zip",
                sha256: "c39787f4af7a3932502d2d48db6f6feaaa836b48a73ef78c32cc3285df61dfaf",
                zip_member: Some("ffprobe"),
                name: "ffprobe",
                executable: true,
            },
        ],
    },
    Engine {
        id: "pandoc",
        files: &[File {
            url: "https://github.com/jgm/pandoc/releases/download/3.14/pandoc-3.14-arm64-macOS.zip",
            sha256: "58d6593884fec9d4424b641b92503c316d9c36decb2891ff8d73ae74dd3b6304",
            zip_member: Some("pandoc-3.14-arm64/bin/pandoc"),
            name: "pandoc",
            executable: true,
        }],
    },
    Engine {
        id: "magick",
        files: &[File {
            url: "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.47/dist/x86/magick.wasm",
            sha256: "c4a8388424d5cd4989918ac953bb977d6c7ddccc1a76ad2a95fe3eeda86c0157",
            zip_member: None,
            name: "magick.wasm",
            executable: false,
        }],
    },
];

pub fn find(id: &str) -> Option<&'static Engine> {
    ENGINES.iter().find(|engine| engine.id == id)
}
