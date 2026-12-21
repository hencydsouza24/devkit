use super::Error;
use std::path::Path;
use std::sync::{Arc, OnceLock};
use svg2pdf::usvg::{self, fontdb};
use svg2pdf::{ConversionOptions, PageOptions};

/// Reading the installed fonts takes a moment, so it happens once.
fn fonts() -> Arc<fontdb::Database> {
    static FONTS: OnceLock<Arc<fontdb::Database>> = OnceLock::new();
    FONTS
        .get_or_init(|| {
            let mut db = fontdb::Database::new();
            db.load_system_fonts();
            Arc::new(db)
        })
        .clone()
}

/// Draws the SVG as vectors, one page the size of the image. Nothing is rasterized
/// unless the SVG uses a filter, which has no vector form in PDF.
pub fn to_pdf(input: &Path) -> Result<Vec<u8>, Error> {
    let failed = |error: &dyn std::fmt::Display| Error::Failed(error.to_string());
    let svg = std::fs::read(input)?;
    // Only images embedded in the file are used: a link to a path would copy a local file into the PDF.
    let options = usvg::Options {
        fontdb: fonts(),
        image_href_resolver: usvg::ImageHrefResolver {
            resolve_string: Box::new(|_, _| None),
            ..usvg::ImageHrefResolver::default()
        },
        ..usvg::Options::default()
    };
    let tree = usvg::Tree::from_data(&svg, &options).map_err(|e| failed(&e))?;
    svg2pdf::to_pdf(&tree, ConversionOptions::default(), PageOptions::default())
        .map_err(|e| failed(&e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(name: &str, content: &[u8]) -> std::path::PathBuf {
        let path =
            std::env::temp_dir().join(format!("devkit-svgpdf-{}-{name}", std::process::id()));
        std::fs::write(&path, content).unwrap();
        path
    }

    #[test]
    fn draws_shapes_masks_and_clips_as_a_pdf() {
        let path = write(
            "ok.svg",
            br##"<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="-5000 300 200 100">
              <defs><clipPath id="c"><rect x="-4990" y="310" width="90" height="80"/></clipPath>
              <mask id="m"><rect x="-4990" y="310" width="180" height="80" fill="white"/></mask></defs>
              <circle cx="-4950" cy="350" r="40" fill="#123456" clip-path="url(#c)" mask="url(#m)"/></svg>"##,
        );
        let pdf = to_pdf(&path).unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
        // One pixel is one point, and the page is the image's size.
        assert!(String::from_utf8_lossy(&pdf).contains("/MediaBox [0 0 200 100]"));
    }

    #[test]
    fn a_file_that_is_not_an_svg_is_an_error() {
        assert!(to_pdf(&write("bad.svg", b"nope")).is_err());
        assert!(to_pdf(Path::new("/nonexistent/x.svg")).is_err());
    }

    #[test]
    fn a_link_to_a_local_file_is_not_followed() {
        let png =
            std::env::temp_dir().join(format!("devkit-svgpdf-{}-real.png", std::process::id()));
        image::RgbaImage::from_pixel(4, 4, image::Rgba([200, 0, 0, 255]))
            .save(&png)
            .unwrap();
        let svg = format!(
            r#"<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><image width="10" height="10" xlink:href="{}"/></svg>"#,
            png.display()
        );
        let pdf = to_pdf(&write("link.svg", svg.as_bytes())).unwrap();
        assert!(!String::from_utf8_lossy(&pdf).contains("/Subtype /Image"));
    }

    /// Your real files: dom-to-svg captures of a web page. Set DEVKIT_SVG_DIR to a folder of them.
    #[test]
    #[ignore]
    fn live_real_world_svgs() {
        let dir = std::env::var("DEVKIT_SVG_DIR").unwrap();
        let out = std::env::var("DEVKIT_PDF_DIR").unwrap();
        let mut count = 0;
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().is_some_and(|e| e == "svg") {
                let pdf = to_pdf(&path).unwrap();
                std::fs::write(
                    Path::new(&out).join(path.with_extension("pdf").file_name().unwrap()),
                    pdf,
                )
                .unwrap();
                count += 1;
            }
        }
        assert!(count > 0);
    }
}
