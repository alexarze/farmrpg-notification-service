import type {
  ApiOkResponse,
  HomeStatusResponse,
  SaveFarmRpgSessionResponse,
  TargetListResponse,
  TestNotificationResponse,
  ToggleKitchenTargetResponse,
  VapidPublicKeyResponse,
} from '../../api/contracts/home.js';

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

export async function fetchHomeStatus(): Promise<HomeStatusResponse> {
  const response = await fetch('/push/status');
  if (!response.ok) {
    throw new Error('Unable to load push status endpoint.');
  }
  return readJson<HomeStatusResponse>(response);
}

export async function fetchPushPublicKey(): Promise<string> {
  const response = await fetch('/push/public-key');
  if (!response.ok) {
    throw new Error('Failed to fetch VAPID public key.');
  }

  const data = await readJson<VapidPublicKeyResponse>(response);
  if (!data.publicKey) {
    throw new Error('Server missing VAPID_PUBLIC_KEY.');
  }

  return data.publicKey;
}

export async function saveFarmRpgSession(
  sessionCookie: string,
): Promise<SaveFarmRpgSessionResponse> {
  const response = await fetch('/farmrpg/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionCookie }),
  });

  const result = await response
    .json()
    .catch(() => ({ ok: false, message: 'Failed to save FarmRPG session.' }));
  if (!response.ok) {
    throw new Error(
      (result as Partial<SaveFarmRpgSessionResponse>).message ||
        'Failed to save FarmRPG session.',
    );
  }

  return result as SaveFarmRpgSessionResponse;
}

export async function registerSubscription(
  subscription: PushSubscription,
): Promise<ApiOkResponse> {
  const response = await fetch('/subscriptions/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(subscription),
  });
  if (!response.ok) {
    throw new Error('Failed to register subscription.');
  }
  return readJson<ApiOkResponse>(response);
}

export async function unregisterSubscription(
  endpoint: string,
): Promise<ApiOkResponse> {
  const response = await fetch('/subscriptions/unregister', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok) {
    throw new Error('Failed to unregister subscription.');
  }
  return readJson<ApiOkResponse>(response);
}

export async function sendTestNotification(): Promise<TestNotificationResponse> {
  const response = await fetch('/notifications/test', { method: 'POST' });
  if (!response.ok) {
    throw new Error('Failed to send test notification.');
  }
  return readJson<TestNotificationResponse>(response);
}

export async function fetchTargets(): Promise<TargetListResponse> {
  const response = await fetch('/targets');
  if (!response.ok) {
    throw new Error('Failed to load notification targets.');
  }
  return readJson<TargetListResponse>(response);
}

export async function setKitchenTarget(
  enabled: boolean,
): Promise<ToggleKitchenTargetResponse> {
  const response = await fetch('/targets/kitchen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) {
    throw new Error('Failed to toggle kitchen target.');
  }
  return readJson<ToggleKitchenTargetResponse>(response);
}