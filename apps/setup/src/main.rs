#![windows_subsystem = "windows"]

mod launch;
mod net;
mod release;
mod ui;

use release::Release;

const ENDPOINT: &str = env!("AVATANCE_ENDPOINT");
const PUBKEY: &str = env!("AVATANCE_PUBKEY");

fn megabytes(bytes: u64) -> f64 {
    bytes as f64 / 1_048_576.0
}

fn download(status: &ui::Status) -> Result<(Release, Vec<u8>), String> {
    let release = Release::parse(&net::get(ENDPOINT, |_, _| {})?, ENDPOINT)?;
    let heading = format!("バージョン {} をダウンロードしています。", release.version);
    status.show(&heading, None);
    let bytes = net::get(&release.url, |read, total| {
        if let Some(total) = total.filter(|&t| t > 0) {
            let text = format!(
                "{heading}\n{:.1} / {:.1} MB",
                megabytes(read),
                megabytes(total)
            );
            status.show(&text, Some((read * 100 / total) as u32));
        }
    })?;
    status.show("署名を確認しています。", None);
    release.verify(&bytes, PUBKEY)?;
    Ok((release, bytes))
}

fn main() {
    let Some(result) = ui::progress("最新のバージョンを確認しています。", download)
    else {
        return;
    };
    if let Err(error) = result.and_then(|(release, bytes)| launch::install(&release.file, &bytes)) {
        if ui::ask_open(&error) {
            launch::open(&release::latest_page(ENDPOINT));
        }
    }
}
