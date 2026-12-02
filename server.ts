import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

function parseIsoDurationToSeconds(iso: string | undefined): number | undefined {
  if (!iso || typeof iso !== 'string') return undefined;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return undefined;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<{status: number; data: any}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {signal: controller.signal});
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {status: res.status, data};
  } finally {
    clearTimeout(timer);
  }
}

function classifyYouTubeApiError(status: number, data: any): {code: string; message: string} {
  const reason = data?.error?.errors?.[0]?.reason || '';
  if (status === 403 && (reason.includes('quota') || reason.includes('dailyLimit'))) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Hạn mức tìm kiếm YouTube tạm thời đã hết. Bạn vẫn có thể dán liên kết trực tiếp hoặc phát tệp trên thiết bị.',
    };
  }
  if (status === 403 || status === 400) {
    return {
      code: 'API_ERROR',
      message: 'Không thể kết nối dịch vụ tìm kiếm YouTube với cấu hình hiện tại.',
    };
  }
  if (status === 404) {
    return {
      code: 'NOT_FOUND',
      message: 'Không tìm thấy nội dung hoặc nội dung đã bị đặt ở chế độ riêng tư.',
    };
  }
  return {
    code: 'NETWORK_ERROR',
    message: 'Không thể tải dữ liệu từ YouTube lúc này. Vui lòng thử lại sau.',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '256kb'}));

  app.get('/api/config/status', (_req: Request, res: Response) => {
    const youtubeKey = (process.env.YOUTUBE_API_KEY || '').trim();
    const syncUrl = (process.env.SYNC_API_URL || '').trim();
    res.json({
      youtubeDiscoveryConfigured: Boolean(youtubeKey),
      accountSyncConfigured: Boolean(syncUrl),
      defaultRegion: 'VN',
    });
  });

  app.get('/api/youtube/search', async (req: Request, res: Response) => {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
      return res.json({
        configured: false,
        errorCode: 'MISSING_API_KEY',
        message: 'Máy chủ chưa cấu hình YOUTUBE_API_KEY để tìm kiếm từ khóa. Bạn vẫn có thể dán liên kết YouTube trực tiếp hoặc phát tệp cá nhân.',
        items: [],
      });
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ || rawQ.length > 150) {
      return res.status(400).json({
        configured: true,
        errorCode: 'INVALID_PARAMS',
        message: 'Từ khóa tìm kiếm không hợp lệ.',
        items: [],
      });
    }

    const typeParam = typeof req.query.type === 'string' ? req.query.type : 'video';
    const allowedTypes = new Set(['video', 'channel', 'playlist']);
    const searchType = allowedTypes.has(typeParam) ? typeParam : 'video';

    const regionRaw = typeof req.query.regionCode === 'string' ? req.query.regionCode.toUpperCase() : 'VN';
    const regionCode = /^[A-Z]{2}$/.test(regionRaw) ? regionRaw : 'VN';

    const safeRaw = typeof req.query.safeSearch === 'string' ? req.query.safeSearch : 'strict';
    const safeSearch = safeRaw === 'moderate' || safeRaw === 'none' ? safeRaw : 'strict';

    const pageTokenRaw = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
    const pageToken = /^[A-Za-z0-9_-]{1,64}$/.test(pageTokenRaw) ? pageTokenRaw : '';

    try {
      const params = new URLSearchParams({
        part: 'snippet',
        q: rawQ,
        type: searchType,
        maxResults: '15',
        regionCode,
        safeSearch,
        relevanceLanguage: 'vi',
        key: apiKey,
      });
      if (pageToken) params.set('pageToken', pageToken);

      const {status, data} = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/search?${params.toString()}`);
      if (status !== 200 || !data) {
        const err = classifyYouTubeApiError(status, data);
        return res.json({configured: true, errorCode: err.code, message: err.message, items: []});
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      const durationMap = new Map<string, {durationSec?: number; embeddable?: boolean}>();

      if (searchType === 'video' && rawItems.length > 0) {
        const videoIds = rawItems
          .map((item: any) => item?.id?.videoId)
          .filter((id: any) => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id));
        if (videoIds.length > 0) {
          const vParams = new URLSearchParams({
            part: 'contentDetails,status',
            id: videoIds.join(','),
            key: apiKey,
          });
          const vRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/videos?${vParams.toString()}`);
          if (vRes.status === 200 && Array.isArray(vRes.data?.items)) {
            for (const v of vRes.data.items) {
              durationMap.set(v.id, {
                durationSec: parseIsoDurationToSeconds(v.contentDetails?.duration),
                embeddable: v.status?.embeddable !== false,
              });
            }
          }
        }
      }

      const items = rawItems
        .map((item: any) => {
          const id = item?.id?.videoId || item?.id?.channelId || item?.id?.playlistId || '';
          const kind = item?.id?.channelId ? 'channel' : item?.id?.playlistId ? 'playlist' : 'video';
          const snippet = item?.snippet || {};
          const thumb =
            snippet.thumbnails?.high?.url ||
            snippet.thumbnails?.medium?.url ||
            snippet.thumbnails?.default?.url ||
            '';
          const extra = durationMap.get(id);
          return {
            id,
            kind,
            title: snippet.title || '',
            description: snippet.description || '',
            channelId: snippet.channelId || '',
            channelTitle: snippet.channelTitle || '',
            publishedAt: snippet.publishedAt || '',
            thumbnailUrl: thumb,
            durationSec: extra?.durationSec,
            embeddable: extra?.embeddable ?? true,
          };
        })
        .filter((x: any) => Boolean(x.id));

      return res.json({
        configured: true,
        items,
        nextPageToken: data.nextPageToken || null,
      });
    } catch {
      return res.json({
        configured: true,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể kết nối tới YouTube lúc này. Kiểm tra mạng và thử lại.',
        items: [],
      });
    }
  });

  app.get('/api/youtube/recommended', async (req: Request, res: Response) => {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
      return res.json({
        configured: false,
        items: [],
        nextPageToken: null,
      });
    }

    const regionRaw = typeof req.query.regionCode === 'string' ? req.query.regionCode.toUpperCase() : 'VN';
    const regionCode = /^[A-Z]{2}$/.test(regionRaw) ? regionRaw : 'VN';

    const categoryRaw = typeof req.query.categoryId === 'string' ? req.query.categoryId.trim() : '';
    const videoCategoryId = /^\d{1,3}$/.test(categoryRaw) ? categoryRaw : '';

    const pageTokenRaw = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
    const pageToken = /^[A-Za-z0-9_-]{1,64}$/.test(pageTokenRaw) ? pageTokenRaw : '';

    const CATEGORY_FALLBACK_QUERY: Record<string, string> = {
      '10': 'âm nhạc',
      '27': 'giáo dục tự học kiến thức',
      '28': 'công nghệ khoa học',
    };

    try {
      const params = new URLSearchParams({
        part: 'snippet,contentDetails,status',
        chart: 'mostPopular',
        regionCode,
        maxResults: '12',
        hl: 'vi',
        key: apiKey,
      });
      if (videoCategoryId) params.set('videoCategoryId', videoCategoryId);
      if (pageToken) params.set('pageToken', pageToken);

      const {status, data} = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/videos?${params.toString()}`);

      // Some regions (e.g. VN) do not publish a mostPopular chart for certain categories like Education (27).
      // Fall back to real YouTube Data API category search so every tab returns real videos.
      if (videoCategoryId && (status === 404 || (status === 200 && (!Array.isArray(data?.items) || data.items.length === 0)))) {
        const sParams = new URLSearchParams({
          part: 'snippet',
          type: 'video',
          videoCategoryId,
          q: CATEGORY_FALLBACK_QUERY[videoCategoryId] || 'kiến thức',
          maxResults: '12',
          regionCode,
          relevanceLanguage: 'vi',
          safeSearch: 'strict',
          key: apiKey,
        });
        if (pageToken) sParams.set('pageToken', pageToken);

        const sRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/search?${sParams.toString()}`);
        if (sRes.status !== 200 || !sRes.data) {
          const err = classifyYouTubeApiError(sRes.status, sRes.data);
          return res.json({configured: true, errorCode: err.code, message: err.message, items: []});
        }

        const rawSearchItems = Array.isArray(sRes.data.items) ? sRes.data.items : [];
        const videoIds = rawSearchItems
          .map((item: any) => item?.id?.videoId)
          .filter((id: any) => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id));
        const durationMap = new Map<string, {durationSec?: number; embeddable?: boolean}>();

        if (videoIds.length > 0) {
          const vParams = new URLSearchParams({
            part: 'contentDetails,status',
            id: videoIds.join(','),
            key: apiKey,
          });
          const vRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/videos?${vParams.toString()}`);
          if (vRes.status === 200 && Array.isArray(vRes.data?.items)) {
            for (const v of vRes.data.items) {
              durationMap.set(v.id, {
                durationSec: parseIsoDurationToSeconds(v.contentDetails?.duration),
                embeddable: v.status?.embeddable !== false,
              });
            }
          }
        }

        const items = rawSearchItems
          .map((item: any) => {
            const id = item?.id?.videoId || '';
            const snippet = item?.snippet || {};
            const thumb =
              snippet.thumbnails?.high?.url ||
              snippet.thumbnails?.medium?.url ||
              snippet.thumbnails?.default?.url ||
              '';
            const extra = durationMap.get(id);
            return {
              id,
              kind: 'video',
              title: snippet.title || '',
              description: snippet.description || '',
              channelId: snippet.channelId || '',
              channelTitle: snippet.channelTitle || 'YouTube',
              publishedAt: snippet.publishedAt || '',
              thumbnailUrl: thumb,
              durationSec: extra?.durationSec,
              embeddable: extra?.embeddable ?? true,
            };
          })
          .filter((x: any) => Boolean(x.id));

        return res.json({
          configured: true,
          items,
          nextPageToken: sRes.data.nextPageToken || null,
        });
      }

      if (status !== 200 || !data) {
        const err = classifyYouTubeApiError(status, data);
        return res.json({configured: true, errorCode: err.code, message: err.message, items: []});
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      const items = rawItems
        .map((v: any) => {
          const snippet = v?.snippet || {};
          const thumb =
            snippet.thumbnails?.high?.url ||
            snippet.thumbnails?.medium?.url ||
            snippet.thumbnails?.default?.url ||
            '';
          return {
            id: v.id,
            kind: 'video',
            title: snippet.title || '',
            description: snippet.description || '',
            channelId: snippet.channelId || '',
            channelTitle: snippet.channelTitle || 'YouTube',
            publishedAt: snippet.publishedAt || '',
            thumbnailUrl: thumb,
            durationSec: parseIsoDurationToSeconds(v.contentDetails?.duration),
            embeddable: v.status?.embeddable !== false,
          };
        })
        .filter((x: any) => Boolean(x.id));

      return res.json({
        configured: true,
        items,
        nextPageToken: data.nextPageToken || null,
      });
    } catch {
      return res.json({
        configured: true,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể tải danh sách đề xuất lúc này.',
        items: [],
      });
    }
  });

  app.get('/api/youtube/video', async (req: Request, res: Response) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({errorCode: 'INVALID_ID', message: 'Mã video YouTube không hợp lệ.'});
    }

    const regionRaw = typeof req.query.regionCode === 'string' ? req.query.regionCode.toUpperCase() : 'VN';
    const regionCode = /^[A-Z]{2}$/.test(regionRaw) ? regionRaw : 'VN';
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();

    if (apiKey) {
      try {
        const params = new URLSearchParams({
          part: 'snippet,contentDetails,status',
          id: videoId,
          key: apiKey,
        });
        const {status, data} = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/videos?${params.toString()}`);
        if (status === 200 && Array.isArray(data?.items)) {
          if (data.items.length === 0) {
            return res.json({
              ok: false,
              errorCode: 'UNAVAILABLE',
              message: 'Video không tồn tại, đã bị xóa hoặc đang ở chế độ riêng tư.',
            });
          }
          const v = data.items[0];
          const restriction = v.contentDetails?.regionRestriction;
          const blockedByRegion =
            (Array.isArray(restriction?.blocked) && restriction.blocked.includes(regionCode)) ||
            (Array.isArray(restriction?.allowed) && !restriction.allowed.includes(regionCode));
          const embeddable = v.status?.embeddable !== false;
          const thumb =
            v.snippet?.thumbnails?.maxres?.url ||
            v.snippet?.thumbnails?.high?.url ||
            v.snippet?.thumbnails?.medium?.url ||
            '';
          return res.json({
            ok: true,
            metadataSource: 'youtube_api',
            item: {
              id: videoId,
              title: v.snippet?.title || `Video YouTube (${videoId})`,
              channelId: v.snippet?.channelId || '',
              channelTitle: v.snippet?.channelTitle || 'YouTube',
              description: v.snippet?.description || '',
              thumbnailUrl: thumb,
              durationSec: parseIsoDurationToSeconds(v.contentDetails?.duration),
              embeddable,
              blockedByRegion,
            },
          });
        }
      } catch {
        // Fall through to oEmbed fallback
      }
    }

    // Keyless oEmbed fallback for pasted links
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
      const {status, data} = await fetchJsonWithTimeout(oembedUrl, 4500);
      if (status === 200 && data?.title) {
        return res.json({
          ok: true,
          metadataSource: 'oembed',
          item: {
            id: videoId,
            title: data.title,
            channelId: '',
            channelTitle: data.author_name || 'YouTube',
            thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            embeddable: true,
            blockedByRegion: false,
          },
        });
      }
      if (status === 401 || status === 403) {
        return res.json({
          ok: true,
          metadataSource: 'fallback',
          item: {
            id: videoId,
            title: `Video YouTube (${videoId})`,
            channelId: '',
            channelTitle: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            embeddable: false,
            blockedByRegion: false,
          },
        });
      }
    } catch {
      // Offline or blocked oEmbed
    }

    return res.json({
      ok: true,
      metadataSource: 'fallback',
      item: {
        id: videoId,
        title: `Video YouTube (${videoId})`,
        channelId: '',
        channelTitle: 'YouTube',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        embeddable: true,
        blockedByRegion: false,
      },
    });
  });

  app.get('/api/youtube/channel', async (req: Request, res: Response) => {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
      return res.json({
        configured: false,
        errorCode: 'MISSING_API_KEY',
        message: 'Cần cấu hình YOUTUBE_API_KEY trên máy chủ để xem trang kênh.',
      });
    }
    const channelId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(channelId)) {
      return res.status(400).json({errorCode: 'INVALID_ID', message: 'Mã kênh không hợp lệ.'});
    }
    const pageTokenRaw = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
    const pageToken = /^[A-Za-z0-9_-]{1,64}$/.test(pageTokenRaw) ? pageTokenRaw : '';

    try {
      const cParams = new URLSearchParams({
        part: 'snippet,contentDetails',
        id: channelId,
        key: apiKey,
      });
      const cRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/channels?${cParams.toString()}`);
      if (cRes.status !== 200 || !cRes.data?.items?.length) {
        const err = classifyYouTubeApiError(cRes.status === 200 ? 404 : cRes.status, cRes.data);
        return res.json({configured: true, errorCode: err.code, message: err.message});
      }
      const ch = cRes.data.items[0];
      const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
      let videos: any[] = [];
      let nextPageToken: string | null = null;

      if (uploadsPlaylistId) {
        const pParams = new URLSearchParams({
          part: 'snippet,contentDetails',
          playlistId: uploadsPlaylistId,
          maxResults: '15',
          key: apiKey,
        });
        if (pageToken) pParams.set('pageToken', pageToken);
        const pRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/playlistItems?${pParams.toString()}`);
        if (pRes.status === 200 && Array.isArray(pRes.data?.items)) {
          nextPageToken = pRes.data.nextPageToken || null;
          videos = pRes.data.items
            .map((it: any) => ({
              id: it.contentDetails?.videoId || it.snippet?.resourceId?.videoId || '',
              kind: 'video',
              title: it.snippet?.title || '',
              channelId,
              channelTitle: ch.snippet?.title || '',
              thumbnailUrl:
                it.snippet?.thumbnails?.high?.url ||
                it.snippet?.thumbnails?.medium?.url ||
                '',
              publishedAt: it.snippet?.publishedAt || '',
            }))
            .filter((v: any) => Boolean(v.id) && v.title !== 'Private video' && v.title !== 'Deleted video');
        }
      }

      return res.json({
        configured: true,
        channel: {
          id: channelId,
          title: ch.snippet?.title || '',
          description: ch.snippet?.description || '',
          thumbnailUrl: ch.snippet?.thumbnails?.high?.url || ch.snippet?.thumbnails?.default?.url || '',
        },
        items: videos,
        nextPageToken,
      });
    } catch {
      return res.json({
        configured: true,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể tải thông tin kênh lúc này.',
      });
    }
  });

  app.get('/api/youtube/playlist', async (req: Request, res: Response) => {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
      return res.json({
        configured: false,
        errorCode: 'MISSING_API_KEY',
        message: 'Cần cấu hình YOUTUBE_API_KEY trên máy chủ để xem danh sách phát công khai.',
      });
    }
    const playlistId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(playlistId)) {
      return res.status(400).json({errorCode: 'INVALID_ID', message: 'Mã danh sách phát không hợp lệ.'});
    }
    const pageTokenRaw = typeof req.query.pageToken === 'string' ? req.query.pageToken.trim() : '';
    const pageToken = /^[A-Za-z0-9_-]{1,64}$/.test(pageTokenRaw) ? pageTokenRaw : '';

    try {
      const plParams = new URLSearchParams({
        part: 'snippet',
        id: playlistId,
        key: apiKey,
      });
      const plRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/playlists?${plParams.toString()}`);
      if (plRes.status !== 200 || !plRes.data?.items?.length) {
        const err = classifyYouTubeApiError(plRes.status === 200 ? 404 : plRes.status, plRes.data);
        return res.json({configured: true, errorCode: err.code, message: err.message});
      }
      const pl = plRes.data.items[0];
      const itemsParams = new URLSearchParams({
        part: 'snippet,contentDetails',
        playlistId,
        maxResults: '25',
        key: apiKey,
      });
      if (pageToken) itemsParams.set('pageToken', pageToken);
      const itRes = await fetchJsonWithTimeout(`${YOUTUBE_API_BASE}/playlistItems?${itemsParams.toString()}`);
      const rawItems = itRes.status === 200 && Array.isArray(itRes.data?.items) ? itRes.data.items : [];
      const items = rawItems
        .map((it: any, index: number) => ({
          id: it.contentDetails?.videoId || it.snippet?.resourceId?.videoId || '',
          kind: 'video',
          position: typeof it.snippet?.position === 'number' ? it.snippet.position : index,
          title: it.snippet?.title || '',
          channelId: it.snippet?.videoOwnerChannelId || pl.snippet?.channelId || '',
          channelTitle: it.snippet?.videoOwnerChannelTitle || pl.snippet?.channelTitle || '',
          thumbnailUrl:
            it.snippet?.thumbnails?.high?.url ||
            it.snippet?.thumbnails?.medium?.url ||
            '',
        }))
        .filter((v: any) => Boolean(v.id) && v.title !== 'Private video' && v.title !== 'Deleted video');

      return res.json({
        configured: true,
        playlist: {
          id: playlistId,
          title: pl.snippet?.title || 'Danh sách phát YouTube',
          description: pl.snippet?.description || '',
          channelTitle: pl.snippet?.channelTitle || '',
          thumbnailUrl: pl.snippet?.thumbnails?.high?.url || pl.snippet?.thumbnails?.medium?.url || '',
        },
        items,
        nextPageToken: itRes.data?.nextPageToken || null,
      });
    } catch {
      return res.json({
        configured: true,
        errorCode: 'NETWORK_ERROR',
        message: 'Không thể tải danh sách phát lúc này.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({error: 'Not found'});
      }
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Muse Tuber server listening on http://localhost:${PORT}`);
  });
}

startServer();
