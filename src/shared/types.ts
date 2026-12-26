export interface VideoMetadata {
  videoId: string;
  title: string;
  channelName: string;
  url: string;
  thumbnailUrl: string;
  duration: string;
}

export type VerdictType =
  | 'worth_watching'
  | 'partially_misleading'
  | 'clickbait'
  | 'insufficient_evidence';

export type ContentQualityType = 'high' | 'medium' | 'low';

export type ThumbnailAlignmentType =
  | 'aligned'
  | 'partially_aligned'
  | 'misleading'
  | 'unknown';

export interface AnalysisResult {
  verdict: VerdictType;
  clickbait_score: number;
  confidence: number;
  reason: string;
  summary: string[];
  useful_timestamp: number | null;
  content_quality: ContentQualityType;
  thumbnail_score: number;
  thumbnail_reason: string;
  thumbnail_alignment: ThumbnailAlignmentType;
}

export type AnalysisStatus = 'idle' | 'analyzing' | 'completed' | 'error';

export interface TabAnalysisState {
  videoId: string | null;
  metadata: VideoMetadata | null;
  status: AnalysisStatus;
  analysis: AnalysisResult | null;
  error: string | null;
}

export interface BrowserTranscriptSegment {
  start: number;
  duration: number;
  text: string;
}

export interface BrowserTranscriptPayload {
  language: string;
  language_code: string;
  is_generated: boolean;
  segments: BrowserTranscriptSegment[];
}

export interface BrowserTranscriptResponse {
  videoId: string;
  transcript: BrowserTranscriptPayload | null;
}

export type ExtensionMessage =
  | { type: 'GET_VIDEO_METADATA' }
  | { type: 'VIDEO_METADATA_UPDATED'; payload: VideoMetadata | null }
  | { type: 'ANALYZE_VIDEO'; payload: VideoMetadata }
  | { type: 'EXTRACT_BROWSER_TRANSCRIPT'; videoId: string }
  | { type: 'SEEK_VIDEO'; timestamp: number }
  | { type: 'GET_TAB_STATE'; tabId: number }
  | { type: 'RETRY_ANALYSIS'; tabId: number }
  | { type: 'TAB_STATE_UPDATED'; tabId: number; state: TabAnalysisState };

export interface VideoMetadataResponse {
  metadata: VideoMetadata | null;
}

export interface TabStateResponse {
  state: TabAnalysisState;
}
