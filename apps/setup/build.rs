use std::fs;

const CONFIG: &str = "../desktop/src-tauri/tauri.conf.json";

fn main() {
    println!("cargo:rerun-if-changed={CONFIG}");
    println!("cargo:rerun-if-changed=setup.rc");
    println!("cargo:rerun-if-changed=setup.manifest");
    let config: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(CONFIG).unwrap()).unwrap();
    let updater = &config["plugins"]["updater"];
    println!(
        "cargo:rustc-env=AVATANCE_PUBKEY={}",
        updater["pubkey"].as_str().unwrap()
    );
    println!(
        "cargo:rustc-env=AVATANCE_ENDPOINT={}",
        updater["endpoints"][0].as_str().unwrap()
    );
    embed_resource::compile("setup.rc", embed_resource::NONE)
        .manifest_required()
        .unwrap();
}
