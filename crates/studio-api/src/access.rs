//! Who may call the API: allowed browser origins and the token for mutating routes.

use axum::body::Body;
use axum::extract::State;
use axum::http::header::CONTENT_TYPE;
use axum::http::{HeaderName, HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::Json;
use tower_http::cors::{AllowOrigin, CorsLayer};

use crate::error::ErrorResponse;
use crate::routes::AppState;

pub const STUDIO_API_TOKEN_HEADER: &str = "x-studio-api-token";

pub(crate) fn cors_layer(allowed_origins: &[String]) -> CorsLayer {
    let origins: Vec<HeaderValue> = allowed_origins
        .iter()
        .filter_map(|origin| HeaderValue::from_str(origin).ok())
        .collect();
    CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([
            Method::GET,
            Method::HEAD,
            Method::OPTIONS,
            Method::POST,
            Method::PUT,
            Method::DELETE,
        ])
        .allow_headers([
            CONTENT_TYPE,
            HeaderName::from_static(STUDIO_API_TOKEN_HEADER),
        ])
}

pub(crate) async fn require_api_token(
    State(state): State<AppState>,
    request: axum::http::Request<Body>,
    next: Next,
) -> Response {
    let Some(expected_token) = state.auth_token.as_deref() else {
        return next.run(request).await;
    };
    if !request.uri().path().starts_with("/api/") || token_exempt_method(request.method()) {
        return next.run(request).await;
    }
    let provided = request
        .headers()
        .get(HeaderName::from_static(STUDIO_API_TOKEN_HEADER))
        .and_then(|value| value.to_str().ok());
    if provided == Some(expected_token) {
        return next.run(request).await;
    }
    (
        StatusCode::UNAUTHORIZED,
        Json(ErrorResponse {
            error: "missing or invalid Studio API token".to_string(),
        }),
    )
        .into_response()
}

fn token_exempt_method(method: &Method) -> bool {
    matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS)
}
