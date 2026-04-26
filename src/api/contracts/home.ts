export interface HomeStatusResponse {
  webPushConfigured: boolean;
  subscriptionCount: number;
  sessionConfigured: boolean;
  userId: string;
}

export interface HomePageInitialData {
  pushStatus: HomeStatusResponse;
}

export interface VapidPublicKeyResponse {
  publicKey?: string;
}

export interface SaveFarmRpgSessionResponse {
  ok: boolean;
  message: string;
  rotated?: boolean;
}

export interface ApiOkResponse {
  ok: boolean;
}

export interface TargetStatus {
  target: string;
  enabled: boolean;
}

export interface TargetListResponse {
  userId: string;
  targets: TargetStatus[];
}

export interface ToggleKitchenTargetResponse extends ApiOkResponse {
  enabled: boolean;
}

export interface TestNotificationResponse extends ApiOkResponse {
  dispatch?: {
    configured: boolean;
    pendingEvents: number;
    processed: number;
    sent: number;
    failed: number;
    skippedNoSubscriptions: number;
    errors?: Array<{ eventId?: number; message: string }>;
  };
}