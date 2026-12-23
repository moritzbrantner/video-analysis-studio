//! Typed view of `config/runtime.json`, which owns the development hosts and
//! ports. `scripts/runtime-config.mjs` reads the same file with the same rules.

use std::collections::BTreeSet;
use std::io::ErrorKind;
use std::net::IpAddr;
use std::num::NonZeroU16;
use std::path::Path;

use anyhow::Context;
use serde::Deserialize;

pub const RUNTIME_CONFIG_PATH: &str = "config/runtime.json";
/// Used when the API starts outside a checkout, so the file stays the only owner.
const BUILT_IN_CONFIG: &str = include_str!("../../../config/runtime.json");

#[derive(Debug, Deserialize, PartialEq)]
pub struct RuntimeConfig {
    pub api: ApiConfig,
    pub ui: UiConfig,
}

#[derive(Debug, Deserialize, PartialEq)]
pub struct ApiConfig {
    pub host: IpAddr,
    pub port: NonZeroU16,
}

#[derive(Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UiConfig {
    pub host: String,
    pub dev_port: NonZeroU16,
    pub e2e_host: String,
    pub e2e_port: NonZeroU16,
}

impl RuntimeConfig {
    /// Reads `path`. A missing file yields the built-in configuration; an
    /// unreadable or invalid one is an error.
    pub fn load(path: &Path) -> anyhow::Result<Self> {
        let contents = match std::fs::read_to_string(path) {
            Ok(contents) => contents,
            Err(error) if error.kind() == ErrorKind::NotFound => BUILT_IN_CONFIG.to_string(),
            Err(error) => {
                return Err(error).with_context(|| format!("cannot read {}", path.display()))
            }
        };
        Self::parse(&contents).with_context(|| format!("invalid runtime config {}", path.display()))
    }

    fn parse(contents: &str) -> anyhow::Result<Self> {
        let config: Self = serde_json::from_str(contents)?;
        for (name, host) in [
            ("ui.host", &config.ui.host),
            ("ui.e2eHost", &config.ui.e2e_host),
        ] {
            anyhow::ensure!(!host.is_empty(), "{name} must be a non-empty string");
        }
        Ok(config)
    }

    /// Browser origins the API accepts: the UI dev server and the e2e server.
    pub fn allowed_origins(&self) -> Vec<String> {
        [
            (&self.ui.host, self.ui.dev_port),
            (&self.ui.e2e_host, self.ui.e2e_port),
        ]
        .into_iter()
        .flat_map(|(host, port)| {
            browser_hosts(host)
                .into_iter()
                .map(move |host| format!("http://{host}:{port}"))
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
    }
}

/// Host names a browser uses to reach a server bound to `host`.
fn browser_hosts(host: &str) -> Vec<String> {
    match host {
        "0.0.0.0" => vec!["127.0.0.1".to_string(), "localhost".to_string()],
        "::" | "[::]" => vec!["[::1]".to_string()],
        other => vec![other.to_string()],
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Value};

    use super::*;

    fn valid() -> Value {
        json!({
            "api": { "host": "127.0.0.1", "port": 6000 },
            "ui": { "host": "0.0.0.0", "devPort": 6001, "e2eHost": "127.0.0.1", "e2ePort": 6002 }
        })
    }

    fn load(contents: &str) -> anyhow::Result<RuntimeConfig> {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("runtime.json");
        std::fs::write(&path, contents).unwrap();
        RuntimeConfig::load(&path)
    }

    #[test]
    fn origins_follow_the_configured_ports() {
        let config = load(&valid().to_string()).unwrap();
        assert_eq!(
            config.allowed_origins(),
            [
                "http://127.0.0.1:6001",
                "http://127.0.0.1:6002",
                "http://localhost:6001",
            ]
        );
    }

    #[test]
    fn a_missing_file_uses_the_committed_configuration() {
        let dir = tempfile::tempdir().unwrap();
        let config = RuntimeConfig::load(&dir.path().join("absent.json")).unwrap();
        assert_eq!(config, RuntimeConfig::parse(BUILT_IN_CONFIG).unwrap());
    }

    #[test]
    fn invalid_files_are_rejected_with_the_path_and_reason() {
        let mut missing_port = valid();
        missing_port["ui"]
            .as_object_mut()
            .unwrap()
            .remove("devPort");
        let mut zero_port = valid();
        zero_port["api"]["port"] = json!(0);
        let mut host_name = valid();
        host_name["api"]["host"] = json!("not an address");
        let mut empty_host = valid();
        empty_host["ui"]["host"] = json!("");

        for (contents, reason) in [
            ("{".to_string(), "EOF"),
            (missing_port.to_string(), "devPort"),
            (zero_port.to_string(), "nonzero"),
            (host_name.to_string(), "IP address"),
            (empty_host.to_string(), "ui.host"),
        ] {
            let message = format!("{:#}", load(&contents).unwrap_err());
            assert!(message.contains("runtime.json"), "{message}");
            assert!(message.contains(reason), "{message}");
        }
    }
}
