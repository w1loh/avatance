use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use minisign_verify::{PublicKey, Signature};

const PLATFORM: &str = "windows-x86_64";
const UNREADABLE: &str = "最新のバージョンの情報を読み取れませんでした。";
const MISMATCH: &str = "ダウンロードしたインストーラーの署名が一致しません。";

pub struct Release {
    pub version: String,
    pub url: String,
    pub file: String,
    signature: String,
}

fn releases(endpoint: &str) -> &str {
    endpoint
        .find("/releases/")
        .map_or(endpoint, |i| &endpoint[..i + "/releases/".len()])
}

pub fn latest_page(endpoint: &str) -> String {
    format!("{}latest", releases(endpoint))
}

fn decode(text: &str) -> Option<String> {
    String::from_utf8(STANDARD.decode(text.trim()).ok()?).ok()
}

impl Release {
    pub fn parse(json: &[u8], endpoint: &str) -> Result<Self, String> {
        let value: serde_json::Value = serde_json::from_slice(json).map_err(|_| UNREADABLE)?;
        let text = |v: &serde_json::Value| v.as_str().map(str::to_owned).ok_or(UNREADABLE);
        let platform = &value["platforms"][PLATFORM];
        let url = text(&platform["url"])?;
        let rest = url
            .strip_prefix(&format!("{}download/", releases(endpoint)))
            .ok_or(UNREADABLE)?;
        let file = rest.rsplit('/').next().unwrap_or_default().to_owned();
        let safe = file
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
        if !safe || !file.ends_with(".exe") || rest.split('/').count() != 2 {
            return Err(UNREADABLE.into());
        }
        Ok(Self {
            version: text(&value["version"])?,
            url,
            file,
            signature: text(&platform["signature"])?,
        })
    }

    pub fn verify(&self, bytes: &[u8], pubkey: &str) -> Result<(), String> {
        let key = decode(pubkey)
            .and_then(|k| PublicKey::decode(&k).ok())
            .ok_or(MISMATCH)?;
        let signature = decode(&self.signature)
            .and_then(|s| Signature::decode(&s).ok())
            .ok_or(MISMATCH)?;
        key.verify(bytes, &signature, true).map_err(|_| MISMATCH)?;
        let named = signature
            .trusted_comment()
            .split('\t')
            .any(|part| part == format!("file:{}", self.file));
        named.then_some(()).ok_or_else(|| MISMATCH.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ENDPOINT: &str = "https://github.com/owner/app/releases/latest/download/latest.json";
    const KEY: &str = "untrusted comment: minisign public key\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3";
    const SIGNATURE: &str = "untrusted comment: signature from minisign secret key
RUQf6LRCGA9i559r3g7V1qNyJDApGip8MfqcadIgT9CuhV3EMhHoN1mGTkUidF/z7SrlQgXdy8ofjb7bNJJylDOocrCo8KLzZwo=
trusted comment: timestamp:1556193335\tfile:test
y/rUw2y8/hOUYjZU71eHp/Wo1KZ40fGy2VJEDl34XMJM+TX48Ss/17u3IvIfbVR1FkZZSNCisQbuQY+bHwhEBg==";

    fn manifest(url: &str) -> Vec<u8> {
        serde_json::json!({ "version": "1.2.3", "platforms": { PLATFORM: { "url": url, "signature": "x" } } })
			.to_string()
			.into_bytes()
    }

    fn release(file: &str) -> Release {
        Release {
            version: "1".into(),
            url: String::new(),
            file: file.into(),
            signature: STANDARD.encode(SIGNATURE),
        }
    }

    #[test]
    fn reads_only_installers_of_the_same_repository() {
        let url = "https://github.com/owner/app/releases/download/v1.2.3/App_1.2.3_x64-setup.exe";
        let found = Release::parse(&manifest(url), ENDPOINT).unwrap();
        assert_eq!(
            (found.version.as_str(), found.file.as_str()),
            ("1.2.3", "App_1.2.3_x64-setup.exe")
        );
        for url in [
            "https://github.com/other/app/releases/download/v1/App.exe",
            "https://github.com/owner/app/releases/download/v1/App.msi",
            "https://github.com/owner/app/releases/download/v1/x/App.exe",
            "https://github.com/owner/app/releases/download/v1/..%5CApp.exe",
        ] {
            assert!(Release::parse(&manifest(url), ENDPOINT).is_err(), "{url}");
        }
        assert!(Release::parse(b"{", ENDPOINT).is_err());
        assert_eq!(
            latest_page(ENDPOINT),
            "https://github.com/owner/app/releases/latest"
        );
    }

    #[test]
    fn verifies_the_signature_and_the_file_name() {
        let key = STANDARD.encode(KEY);
        assert!(release("test").verify(b"test", &key).is_ok());
        assert!(release("test").verify(b"tampered", &key).is_err());
        assert!(release("other").verify(b"test", &key).is_err());
        assert!(release("test").verify(b"test", "invalid").is_err());
    }
}
