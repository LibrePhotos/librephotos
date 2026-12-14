#[cfg(ml_runtime)]
fn main() {
    use std::path::PathBuf;
    use std::time::Instant;

    use librephotos_viewer_lib::ml::manifest::Manifest;
    use librephotos_viewer_lib::ml::ocr::{model::Reader, picture, Rules};
    use librephotos_viewer_lib::ml::{download::sha256_file, RuntimeFile, TEXT_IN_PICTURES};

    let mut args = std::env::args().skip(1);
    let (Some(models), Some(runtime)) = (args.next(), args.next()) else {
        eprintln!(
            "usage: ocr <folder with det.onnx and rec.onnx> <ONNX Runtime library> <picture>..."
        );
        std::process::exit(2);
    };
    let path = PathBuf::from(runtime);
    let runtime = sha256_file(&path)
        .ok()
        .map(|sha256| RuntimeFile { path, sha256 });
    let rules = Rules::of(Manifest::bundled().pack(TEXT_IN_PICTURES));
    let reader = Reader::new(PathBuf::from(models), runtime, rules);
    for name in args {
        let started = Instant::now();
        let picture = match picture(name.as_ref()) {
            Ok(picture) => picture,
            Err(e) => {
                eprintln!("{name}: {e}");
                continue;
            }
        };
        let decoded = started.elapsed();
        match reader.read(&picture, &|| false) {
            Ok(page) => println!(
                "{}",
                serde_json::json!({
                    "name": name,
                    "text": page.text(),
                    "blocks": page.blocks,
                    "text_area_fraction": page.text_area,
                    "image_width": page.width,
                    "image_height": page.height,
                    "decode_ms": decoded.as_millis(),
                    "total_ms": started.elapsed().as_millis(),
                })
            ),
            Err(e) => eprintln!("{name}: {e:?}"),
        }
    }
}

#[cfg(not(ml_runtime))]
fn main() {}
