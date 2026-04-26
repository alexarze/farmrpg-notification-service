import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  HomePageInitialData,
  HomeStatusResponse,
} from '../../api/contracts/home.js';
import {
  fetchHomeStatus,
  fetchPushPublicKey,
  fetchTargets,
  registerSubscription,
  saveFarmRpgSession as saveFarmRpgSessionRequest,
  sendTestNotification,
  setKitchenTarget,
  unregisterSubscription,
} from '../api/home.js';
import { getPushRegistration, toApplicationServerKey } from '../lib/push.js';
import { stamp } from '../lib/status.js';

const styles = `
  :root {
    --bg: #f2efe7;
    --panel: #fffdf8;
    --ink: #1f2a1f;
    --accent: #2f7d32;
    --accent-2: #115293;
    --accent-3: #8f5d0f;
    --danger: #9b1c1c;
    --border: #d8d0be;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Avenir Next', 'Segoe UI', sans-serif;
    color: var(--ink);
    background:
      radial-gradient(circle at 10% 10%, #d4e9c6 0%, transparent 45%),
      radial-gradient(circle at 90% 0%, #f9e4b7 0%, transparent 40%),
      var(--bg);
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 1rem;
  }
  .card {
    width: min(720px, 100%);
    background: var(--panel);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 1rem 1.25rem;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.08);
  }
  h1 {
    margin: 0;
    font-size: 1.5rem;
  }
  p {
    margin: 0.25rem 0 0.75rem;
  }
  .stack {
    display: grid;
    gap: 0.75rem;
  }
  .section {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #e7dcc9;
  }
  .section h2 {
    margin: 0 0 0.4rem;
    font-size: 1.02rem;
  }
  label {
    display: grid;
    gap: 0.35rem;
    font-size: 0.95rem;
    font-weight: 600;
  }
  textarea {
    width: 100%;
    min-height: 116px;
    resize: vertical;
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 0.75rem;
    background: #fff;
    color: var(--ink);
    font: 0.92rem/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0.8rem 0;
  }
  button {
    border: 0;
    border-radius: 999px;
    padding: 0.55rem 0.95rem;
    font-weight: 700;
    cursor: pointer;
    font: inherit;
  }
  button:disabled {
    opacity: 0.65;
    cursor: wait;
  }
  .btn-green {
    background: var(--accent);
    color: white;
  }
  .btn-muted {
    background: #d8dfd0;
  }
  .btn-blue {
    background: var(--accent-2);
    color: white;
  }
  .btn-gold {
    background: var(--accent-3);
    color: white;
  }
  .btn-sand {
    background: #eedcb8;
  }
  .status {
    background: #f7f2e5;
    border: 1px solid #e1d8c4;
    border-radius: 10px;
    padding: 0.75rem;
    min-height: 2rem;
    white-space: pre-wrap;
  }
  .status.error {
    color: var(--danger);
  }
  details {
    border: 1px solid #e5d8bc;
    border-radius: 12px;
    background: #fbf7ee;
    padding: 0.75rem 0.85rem;
  }
  summary {
    cursor: pointer;
    font-weight: 700;
  }
  ol {
    margin: 0.65rem 0 0;
    padding-left: 1.2rem;
  }
  li + li {
    margin-top: 0.35rem;
  }
  .hint {
    font-size: 0.9rem;
    color: #6d5a34;
  }
  .pill-row {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .pill {
    padding: 0.35rem 0.65rem;
    border-radius: 999px;
    background: #efe8d8;
    font-size: 0.85rem;
  }
  code {
    background: #f0eadb;
    padding: 0.1rem 0.3rem;
    border-radius: 4px;
  }
`;

function getInitialData(): HomePageInitialData | null {
  const candidate = window.__INITIAL_DATA__ as
    | HomePageInitialData
    | null
    | undefined;
  return candidate ?? null;
}

function App() {
  const initialData = getInitialData();
  const [sessionCookie, setSessionCookie] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [status, setStatus] = useState({
    text: 'Ready.',
    error: false,
  });
  const [pushStatus, setPushStatus] = useState<HomeStatusResponse | null>(
    initialData?.pushStatus ?? null,
  );

  function log(message: string, error = false): void {
    setStatus({ text: stamp(message), error });
  }

  async function refreshStatus(): Promise<void> {
    try {
      const nextStatus = await fetchHomeStatus();
      setPushStatus(nextStatus);
      if (!window.isSecureContext) {
        log(
          'Warning: this page is not in a secure context. Web Push requires HTTPS, except localhost.',
          true,
        );
        return;
      }
      if (!nextStatus.webPushConfigured) {
        log('Server missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY.', true);
        return;
      }
      log(
        `Push ready. Registered subscriptions: ${nextStatus.subscriptionCount}. FarmRPG session: ${nextStatus.sessionConfigured ? 'configured' : 'missing'}.`,
      );
    } catch {
      log('Unable to load push status endpoint.', true);
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function runAction(
    name: string,
    action: () => Promise<void>,
  ): Promise<void> {
    setBusyAction(name);
    try {
      await action();
      await refreshStatus();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unexpected error';
      log(message, true);
    } finally {
      setBusyAction(null);
    }
  }

  async function saveFarmRpgSession(): Promise<void> {
    const trimmedCookie = sessionCookie.trim();
    if (!trimmedCookie) {
      throw new Error(
        'Paste the FarmRPG Cookie header before saving the session.',
      );
    }

    const result = await saveFarmRpgSessionRequest(trimmedCookie);
    log(
      `${result.message || 'FarmRPG session saved.'}${result.rotated ? ' FarmRPG rotated the cookie and the refreshed value was stored.' : ''}`,
    );
  }

  async function subscribe(): Promise<void> {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error(`Notification permission not granted (${permission}).`);
    }

    const registration = await getPushRegistration();
    const publicKey = await fetchPushPublicKey();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toApplicationServerKey(publicKey),
      });
    }

    await registerSubscription(subscription);
    log('Subscribed and registered with API.');
  }

  async function unsubscribe(): Promise<void> {
    const registration = await getPushRegistration();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      log('No existing subscription on this device.');
      return;
    }

    await unregisterSubscription(subscription.endpoint);
    await subscription.unsubscribe();
    log('Unsubscribed from API and browser push manager.');
  }

  async function sendTest(): Promise<void> {
    const result = await sendTestNotification();
    const summary = result.dispatch;
    if (!summary || !summary.configured) {
      throw new Error('Web Push is not configured on the server.');
    }
    if (summary.sent > 0) {
      log(
        `Test push sent. Delivered: ${summary.sent}, failed: ${summary.failed}.`,
      );
      return;
    }
    const firstError =
      summary.errors?.[0]?.message || 'No delivery result available.';
    throw new Error(`Push delivery failed: ${firstError}`);
  }

  async function toggleKitchen(): Promise<void> {
    const current = await fetchTargets();
    const kitchen = current.targets.find(
      (target) => target.target === 'kitchen',
    );
    const nextEnabled = !(kitchen && kitchen.enabled);

    await setKitchenTarget(nextEnabled);
    log(`Kitchen target now ${nextEnabled ? 'enabled' : 'disabled'}.`);
  }

  return (
    <>
      <style>{styles}</style>
      <main className="card">
        <h1>FarmRPG Push Setup</h1>
        <p>
          Use this page on your phone browser to register Web Push notifications
          for this service.
        </p>
        <p>
          Open URL: <code>{window.location.origin}</code>
        </p>

        <div className="pill-row">
          <span className="pill">
            Push:{' '}
            {pushStatus?.webPushConfigured
              ? 'configured'
              : 'missing VAPID keys'}
          </span>
          <span className="pill">
            Session: {pushStatus?.sessionConfigured ? 'configured' : 'missing'}
          </span>
          <span className="pill">
            Subscriptions: {pushStatus?.subscriptionCount ?? 0}
          </span>
        </div>

        <section className="section stack">
          <h2>1. Register FarmRPG Session</h2>
          <p>
            Paste the full FarmRPG <code>Cookie</code> request header here. The
            service validates it against <code>/kitchen.php</code> and stores
            only the session cookie string, never your username or password.
          </p>
          <label htmlFor="sessionCookie">
            FarmRPG Cookie Header
            <textarea
              id="sessionCookie"
              value={sessionCookie}
              onChange={(event) => setSessionCookie(event.currentTarget.value)}
              placeholder="HighwindFRPG=...; farmrpg_token=...; other_cookie=..."
            />
          </label>
          <details>
            <summary>How to get the session cookies</summary>
            <ol>
              <li>Log into FarmRPG normally in your browser.</li>
              <li>
                Open the browser developer tools and go to the Network tab.
              </li>
              <li>
                Refresh the page or open{' '}
                <code>https://farmrpg.com/kitchen.php</code>.
              </li>
              <li>
                Select the <code>kitchen.php</code> request and find the
                outgoing <code>Cookie</code> request header.
              </li>
              <li>
                Copy the entire header value, including{' '}
                <code>HighwindFRPG</code> and <code>farmrpg_token</code>, and
                paste it above.
              </li>
            </ol>
            <p className="hint">
              Do not paste your username or password here. The goal is only to
              capture the authenticated browser session that FarmRPG already
              issued.
            </p>
          </details>
          <div className="actions">
            <button
              className="btn-gold"
              type="button"
              disabled={busyAction === 'saveSession'}
              onClick={() => void runAction('saveSession', saveFarmRpgSession)}
            >
              Save FarmRPG Session
            </button>
          </div>
        </section>

        <section className="section stack">
          <h2>2. Register This Device For Push</h2>
          <div className="actions">
            <button
              className="btn-green"
              type="button"
              disabled={busyAction === 'subscribe'}
              onClick={() => void runAction('subscribe', subscribe)}
            >
              Subscribe
            </button>
            <button
              className="btn-muted"
              type="button"
              disabled={busyAction === 'unsubscribe'}
              onClick={() => void runAction('unsubscribe', unsubscribe)}
            >
              Unsubscribe
            </button>
            <button
              className="btn-blue"
              type="button"
              disabled={busyAction === 'test'}
              onClick={() => void runAction('test', sendTest)}
            >
              Send Test Push
            </button>
            <button
              className="btn-sand"
              type="button"
              disabled={busyAction === 'toggleKitchen'}
              onClick={() => void runAction('toggleKitchen', toggleKitchen)}
            >
              Toggle Kitchen Target
            </button>
          </div>
        </section>

        <pre className={`status${status.error ? ' error' : ''}`}>
          {status.text}
        </pre>
      </main>
    </>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing root element');
}

createRoot(root).render(<App />);
