//! Maps `StudioError` to HTTP status codes and the JSON error body.

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;
use studio_core::StudioError;

#[derive(Debug, Serialize)]
pub(crate) struct ErrorResponse {
    pub(crate) error: String,
}

pub(crate) struct ApiError(pub(crate) StudioError);

impl From<StudioError> for ApiError {
    fn from(value: StudioError) -> Self {
        Self(value)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match self.0 {
            StudioError::InvalidRequest(_) => StatusCode::BAD_REQUEST,
            StudioError::RunNotFound(_) | StudioError::ReportNotFound(_) => StatusCode::NOT_FOUND,
            StudioError::MissingDependency(_) => StatusCode::FAILED_DEPENDENCY,
            StudioError::Canceled(_) => StatusCode::CONFLICT,
            StudioError::Workflow(_)
            | StudioError::Io(_)
            | StudioError::Json(_)
            | StudioError::Sqlite(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };
        (
            status,
            Json(ErrorResponse {
                error: self.0.to_string(),
            }),
        )
            .into_response()
    }
}
