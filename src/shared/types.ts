export interface VideoMetadata {
  videoId: string;
  title: string;
  channelName: string;
  url: string;
  thumbnailUrl: string;
  duration: string;
}

export type ExtensionMessage =
  | { type: 'GET_VIDEO_METADATA' }
  | { type: 'VIDEO_METADATA_UPDATED'; payload: VideoMetadata | null };

export interface VideoMetadataResponse {
  metadata: VideoMetadata | null;
}
