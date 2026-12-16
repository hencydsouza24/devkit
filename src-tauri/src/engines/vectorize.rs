use super::Error;
use std::path::Path;
use vtracer::{ColorImage, Config, Preset};

pub fn to_svg(input: &Path, mode: &str, optimize: bool) -> Result<String, Error> {
    let failed = |error: &dyn std::fmt::Display| Error::Failed(error.to_string());
    let decoded = image::ImageReader::open(input)?
        .with_guessed_format()?
        .decode()
        .map_err(|e| failed(&e))?
        .into_rgba8();
    let picture = ColorImage {
        width: decoded.width() as usize,
        height: decoded.height() as usize,
        pixels: decoded.into_raw(),
    };
    let mut config = Config::from_preset(match mode {
        "bw" => Preset::Bw,
        "photo" => Preset::Photo,
        _ => Preset::Poster,
    });
    if optimize {
        config.simplify = Some(1.0);
    }
    let pipeline = config.build().map_err(|e| failed(&e))?;
    pipeline.to_svg(&picture).map_err(|e| failed(&e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> std::path::PathBuf {
        let path =
            std::env::temp_dir().join(format!("devkit-vectorize-{}.png", std::process::id()));
        let image = image::RgbaImage::from_fn(64, 64, |x, _| {
            image::Rgba(if x < 32 {
                [220, 30, 30, 255]
            } else {
                [30, 30, 220, 255]
            })
        });
        image.save(&path).unwrap();
        path
    }

    #[test]
    fn traces_an_image_into_svg_paths_in_every_mode() {
        let path = sample();
        for mode in ["bw", "poster", "photo"] {
            let svg = to_svg(&path, mode, true).unwrap();
            assert!(svg.contains("<svg") && svg.contains("<path"), "{mode}");
        }
    }

    #[test]
    fn a_file_that_is_not_an_image_is_an_error() {
        let path =
            std::env::temp_dir().join(format!("devkit-vectorize-{}.txt.png", std::process::id()));
        std::fs::write(&path, b"nope").unwrap();
        assert!(to_svg(&path, "poster", false).is_err());
    }
}
