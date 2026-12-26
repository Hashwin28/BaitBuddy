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

export interface AnalysisResult {
  verdict: VerdictType;
  clickbait_score: number;
  confidence: number;
  reason: string;
  summary: string[];
  useful_timestamp: number | null;
  content_quality: ContentQualityType;
}

export type AnalysisStatus = 'idle' | 'analyzing' | 'completed' | 'error';

export interface TabAnalysisState {
  videoId: string | null;
  metadata: VideoMetadata | null;
  status: AnalysisStatus;
  analysis: AnalysisResult | null;
  error: string | null;
}

export type ExtensionMessage =
  | { type: 'GET_VIDEO_METADATA' }
  | { type: 'VIDEO_METADATA_UPDATED'; payload: VideoMetadata | null }
  | { type: 'ANALYZE_VIDEO'; payload: VideoMetadata }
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
