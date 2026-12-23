//! Events derived from transcript segments: the studio's own speech cues, plus
//! the predictions of an optional external text model.

use text_core::{tokenize, tokenize_words, TextProcessingOptions, TextSegment, TokenKind};
use video_analysis_core::AnalysisEvent;
use video_analysis_models::{ExternalCommandModel, ModelTextAnalyzer};

use crate::error::Result;

const SPEECH_CUE_ANALYZER: &str = "transcript_heuristics";
const TEXT_MODEL_ANALYZER: &str = "transcript_text_model";
const LONG_SEGMENT_WORDS: usize = 30;

pub(crate) struct TranscriptAnalyzer {
    model: Option<ModelTextAnalyzer<ExternalCommandModel>>,
    events: Vec<AnalysisEvent>,
}

impl TranscriptAnalyzer {
    pub(crate) fn new(model: Option<ExternalCommandModel>) -> Self {
        Self {
            model: model.map(|backend| ModelTextAnalyzer::new(TEXT_MODEL_ANALYZER, backend)),
            events: Vec::new(),
        }
    }

    pub(crate) fn process_segment(&mut self, segment: &TextSegment<'_>) -> Result<()> {
        self.events.extend(speech_cues(segment));
        if let Some(model) = &mut self.model {
            self.events.extend(model.analyze_segment(segment)?);
        }
        Ok(())
    }

    pub(crate) fn events(&self) -> &[AnalysisEvent] {
        &self.events
    }
}

/// Literal surface cues (punctuation, tokens, length); no language understanding.
fn speech_cues(segment: &TextSegment<'_>) -> Vec<AnalysisEvent> {
    let text = segment.text.trim();
    let tokens = tokenize(text, &TextProcessingOptions::default());
    let has_token = |kind: TokenKind| tokens.iter().any(|token| token.kind == kind);
    [
        ("speech:question", text.ends_with(['?', '؟', '？'])),
        ("speech:url", has_token(TokenKind::Url)),
        ("speech:number", has_token(TokenKind::Number)),
        (
            "speech:long_segment",
            tokenize_words(text).len() >= LONG_SEGMENT_WORDS,
        ),
    ]
    .into_iter()
    .filter(|(_, present)| *present)
    .map(|(label, _)| {
        let event = AnalysisEvent::new(SPEECH_CUE_ANALYZER, label);
        match segment.timestamp {
            Some(timestamp) => event.at_timestamp(timestamp),
            None => event,
        }
    })
    .collect()
}

#[cfg(test)]
mod tests {
    use text_core::{Timebase, Timestamp};

    use super::*;

    fn labels(text: &str) -> Vec<String> {
        let segment = TextSegment {
            segment_index: 0,
            timestamp: None,
            text,
            language: None,
            is_final: true,
        };
        speech_cues(&segment)
            .into_iter()
            .map(|event| event.label)
            .collect()
    }

    #[test]
    fn speech_cues_are_reported_in_a_fixed_order() {
        assert_eq!(
            labels("Visit https://example.com at 3?"),
            ["speech:question", "speech:url", "speech:number"]
        );
        assert!(labels("A plain sentence.").is_empty());
    }

    #[test]
    fn long_segments_start_at_thirty_words() {
        assert!(labels(&"word ".repeat(29)).is_empty());
        assert_eq!(labels(&"word ".repeat(30)), ["speech:long_segment"]);
    }

    #[test]
    fn events_keep_the_segment_timestamp() {
        let timestamp = Timestamp::new(1_500, Timebase::new(1, 1_000));
        let mut analyzer = TranscriptAnalyzer::new(None);
        analyzer
            .process_segment(&TextSegment {
                segment_index: 0,
                timestamp: Some(timestamp),
                text: "Really?",
                language: None,
                is_final: true,
            })
            .unwrap();

        let [event] = analyzer.events() else {
            panic!("expected one event");
        };
        assert_eq!(event.analyzer, "transcript_heuristics");
        assert_eq!(event.timestamp, Some(timestamp));
    }
}
