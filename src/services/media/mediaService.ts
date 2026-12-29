import { Platform } from 'react-native';
import { API_BASE_URL, createIdempotencyKey, grpcClients } from '@/src/services/grpc';
import type { MediaAssetGrpcDto } from '@/src/services/grpc/generated/media_pb';

export const MediaUsageContext = {
  EKIP_COVER: 1,
  USER_AVATAR: 2,
  USER_BANNER: 3,
  CHAT_ATTACHMENT: 4,
  CHAT_THEME: 5,
  ABUSE_REPORT_EVIDENCE: 6,
  FACE_VERIFICATION_SELFIE: 7,
} as const;

export type MediaUsageContextValue = (typeof MediaUsageContext)[keyof typeof MediaUsageContext];

export interface UploadMediaInput {
  uri: string;
  usageContext: MediaUsageContextValue;
  mimeType?: string | null;
  fileName?: string | null;
}

const readUrlCache = new Map<string, string | null>();

function normalizeMimeType(raw?: string | null, uri?: string): string {
  const cleaned = raw?.split(';')[0]?.trim().toLowerCase();
  if (cleaned && cleaned !== 'application/octet-stream') {
    return cleaned === 'image/jpg' ? 'image/jpeg' : cleaned;
  }

  const lowerUri = uri?.toLowerCase() ?? '';
  if (lowerUri.endsWith('.png')) return 'image/png';
  if (lowerUri.endsWith('.webp')) return 'image/webp';
  if (lowerUri.endsWith('.gif')) return 'image/gif';
  if (lowerUri.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function resolveFileName(fileName: string | null | undefined, mimeType: string): string {
  const trimmed = fileName?.trim();
  if (trimmed) return trimmed;
  const ext = mimeType.split('/')[1] || 'jpg';
  return `upload-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

function getApiHostname(): string | null {
  try {
    return new URL(API_BASE_URL).hostname;
  } catch {
    return null;
  }
}

export function normalizeMediaUrlForPlatform(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  if (Platform.OS === 'web') return rawUrl;

  const apiHost = getApiHostname();
  if (!apiHost || apiHost === 'localhost' || apiHost === '127.0.0.1') {
    return rawUrl;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      parsed.hostname = apiHost;
      return parsed.toString();
    }
  } catch {
    // Return original string if URL parsing fails.
  }
  return rawUrl;
}

export const mediaService = {
  async uploadMedia(input: UploadMediaInput): Promise<{ asset: MediaAssetGrpcDto; readUrl: string | null }> {
    const fileRes = await fetch(input.uri);
    const arrayBuffer = await fileRes.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const headerType = fileRes.headers.get('content-type');
    const contentType = normalizeMimeType(input.mimeType || headerType, input.uri);
    const fileName = resolveFileName(input.fileName, contentType);

    const ticket = await grpcClients.media.requestMediaUpload({
      usageContext: input.usageContext,
      contentType,
      fileSizeBytes: BigInt(bytes.byteLength),
      fileName,
    });

    const uploadHeaders: Record<string, string> = {
      'Content-Type': contentType,
      ...ticket.requiredHeaders,
    };

    const uploadUrl = normalizeMediaUrlForPlatform(ticket.uploadUrl);
    const putResponse = await fetch(uploadUrl, {
      method: 'PUT',
      headers: uploadHeaders,
      body: bytes,
    });

    if (!putResponse.ok) {
      throw new Error(`Media upload failed with HTTP ${putResponse.status}`);
    }

    const asset = await grpcClients.media.completeMediaUpload({
      idempotencyKey: createIdempotencyKey(),
      mediaAssetId: ticket.mediaAssetId,
    });

    const readUrl = asset.publicUrl
      ? normalizeMediaUrlForPlatform(asset.publicUrl)
      : await this.resolveMediaUrl(asset.id, true);

    if (readUrl) {
      readUrlCache.set(asset.id, readUrl);
    }

    return { asset, readUrl };
  },

  async resolveMediaUrl(assetId?: string | null, forceRefresh = false): Promise<string | null> {
    if (!assetId) return null;
    if (!forceRefresh && readUrlCache.has(assetId)) {
      return readUrlCache.get(assetId) ?? null;
    }

    try {
      const res = await grpcClients.media.getMediaReadUrl({ mediaAssetId: assetId });
      const url = res.readUrl ? normalizeMediaUrlForPlatform(res.readUrl) : null;
      readUrlCache.set(assetId, url);
      return url;
    } catch {
      return null;
    }
  },
};
