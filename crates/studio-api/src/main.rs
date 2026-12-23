mod runtime_config;

use std::fs;
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};

use clap::Parser;
use runtime_config::{RuntimeConfig, RUNTIME_CONFIG_PATH};
use studio_api::{build_app_with_options, ApiOptions};
use studio_core::RunManager;
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

#[derive(Debug, Parser)]
#[command(
    name = "studio-api",
    version,
    about = "Video Analysis Studio localhost API"
)]
struct Cli {
    #[arg(long)]
    host: Option<IpAddr>,
    #[arg(long)]
    port: Option<u16>,
    #[arg(long, default_value = "./studio-data")]
    data_dir: PathBuf,
    #[arg(long, default_value = "./studio-data/dev-api-token")]
    auth_token_file: PathBuf,
    #[arg(long)]
    disable_dev_auth: bool,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cli = Cli::parse();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env())
        .init();

    let config = RuntimeConfig::load(Path::new(RUNTIME_CONFIG_PATH))?;
    let bind = SocketAddr::new(
        cli.host.unwrap_or(config.api.host),
        cli.port.unwrap_or(config.api.port.get()),
    );
    let listener = TcpListener::bind(bind).await?;
    let auth_token = if cli.disable_dev_auth {
        None
    } else {
        Some(load_or_create_auth_token(&cli.auth_token_file)?)
    };
    let app = build_app_with_options(
        RunManager::new(cli.data_dir),
        ApiOptions {
            auth_token,
            allowed_origins: config.allowed_origins(),
        },
    );
    tracing::info!(%bind, "studio-api listening");
    axum::serve(listener, app).await?;
    Ok(())
}

fn load_or_create_auth_token(path: &PathBuf) -> anyhow::Result<String> {
    if let Ok(token) = std::env::var("STUDIO_API_TOKEN") {
        let token = token.trim().to_string();
        if !token.is_empty() {
            return Ok(token);
        }
    }
    if let Ok(token) = fs::read_to_string(path) {
        let token = token.trim().to_string();
        if !token.is_empty() {
            return Ok(token);
        }
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let token = format!("{}{}", uuid::Uuid::new_v4(), uuid::Uuid::new_v4());
    fs::write(path, format!("{token}\n"))?;
    Ok(token)
}
