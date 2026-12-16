use std::process::Command;

fn link_clang_runtime() {
    let out = Command::new("clang")
        .arg("--print-resource-dir")
        .output()
        .expect("clang is needed to build for macOS");
    let dir = String::from_utf8_lossy(&out.stdout);
    println!("cargo::rustc-link-search=native={}/lib/darwin", dir.trim());
    println!("cargo::rustc-link-lib=static:-bundle=clang_rt.osx");
}

fn main() {
    println!("cargo::rustc-check-cfg=cfg(ml_runtime)");
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let arch = std::env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    match (os.as_str(), arch.as_str()) {
        ("windows" | "linux", "x86_64") => println!("cargo::rustc-cfg=ml_runtime"),
        ("macos", "aarch64") => {
            println!("cargo::rustc-cfg=ml_runtime");
            link_clang_runtime();
        }
        _ => {}
    }
    tauri_build::build()
}
