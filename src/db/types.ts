export type PollTargetName = 'kitchen';

export interface KitchenState {
  activeMeals: number;
  nextCompletionAt: string | null;
  nextStirAt: string | null;
  nextTasteAt: string | null;
  nextSeasonAt: string | null;
  readyToStirOvenIds: number[];
  readyToTasteOvenIds: number[];
  readyToSeasonOvenIds: number[];
  source: 'json' | 'html' | 'unknown';
  rawHash: string;
}

export interface NotificationEvent {
  id: number;
  userId: string;
  target: PollTargetName;
  eventType: string;
  title: string;
  body: string;
  payloadJson: string;
  idempotencyKey: string;
  status: 'pending' | 'sent' | 'failed';
  createdAt: string;
}
