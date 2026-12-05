import type {
  CompleteRequest,
  CompleteResponse,
  CreateUgcRequest,
  CreateUgcResponse,
  InitPayload,
  ShareCommentResponse,
  SubmitRoundRequest,
  SubmitRoundResponse,
  SubscribeResponse,
} from '../../shared/types';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

const extractErrorMessage = (data: unknown, fallback: string): string => {
  if (isRecord(data) && typeof data.message === 'string') {
    return data.message;
  }
  return fallback;
};

async function requestJson<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackError: string
): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let errBody: unknown;
    try {
      errBody = await res.json();
    } catch {
      errBody = undefined;
    }
    throw new Error(extractErrorMessage(errBody, fallbackError));
  }
  const payload: T = await res.json();
  return payload;
}

export const fetchInit = (): Promise<InitPayload> =>
  requestJson<InitPayload>('/api/init', undefined, 'Failed to load puzzle');

export const submitRoundApi = (
  body: SubmitRoundRequest
): Promise<SubmitRoundResponse> =>
  requestJson<SubmitRoundResponse>(
    '/api/submit-round',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Failed to verify cut'
  );

export const completePuzzleApi = (
  body: CompleteRequest
): Promise<CompleteResponse> =>
  requestJson<CompleteResponse>(
    '/api/complete',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Failed to save score'
  );

export const shareCommentApi = (): Promise<ShareCommentResponse> =>
  requestJson<ShareCommentResponse>(
    '/api/share-comment',
    {
      method: 'POST',
    },
    'Could not post comment'
  );

export const createUgcApi = (
  body: CreateUgcRequest
): Promise<CreateUgcResponse> =>
  requestJson<CreateUgcResponse>(
    '/api/create-ugc',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Failed to create challenge'
  );

export const subscribeSubredditApi = (): Promise<SubscribeResponse> =>
  requestJson<SubscribeResponse>(
    '/api/subscribe',
    { method: 'POST' },
    'Could not join subreddit'
  );
