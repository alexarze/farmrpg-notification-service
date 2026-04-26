export interface DebugPageInitialData {
  baseUrl: string;
  kitchenPath: string;
}

export interface DebugFetchRequest {
  baseUrl?: string;
  path: string;
  method?: 'GET' | 'POST';
  sessionCookie?: string;
  accept?: string;
  xRequestedWith?: boolean;
  extraHeadersJson?: string;
  requestBody?: string;
  timeoutMs?: number;
}

export interface DebugFetchResponse {
  meta: {
    url: string;
    status: number;
    statusText: string;
    ok: boolean;
    durationMs: number;
    contentType: string | null;
    bodyLength: number;
    truncated: boolean;
    responseHeaders: Record<string, string>;
    setCookies: string[];
  };
  parsers: {
    kitchen: {
      countdowns: string[];
      countdownCount: number;
      kitchenOverview: unknown;
      actionAvailability: unknown;
      kitchenStatus: unknown;
    };
  };
  mergedCookie: string | null;
  rawBody: string;
}