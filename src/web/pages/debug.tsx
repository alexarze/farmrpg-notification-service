import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DebugFetchResponse,
  DebugPageInitialData,
} from '../../api/contracts/debug.js';
import { runDebugFetch } from '../api/debug.js';
import { stamp } from '../lib/status.js';

type DebugMethod = 'GET' | 'POST';
type ResponseTab = 'raw' | 'kitchen';
type KitchenTab = 'overview' | 'actions' | 'status' | 'countdowns';

interface DebugFormState {
  baseUrl: string;
  path: string;
  method: DebugMethod;
  timeoutMs: string;
  sessionCookie: string;
  accept: string;
  xRequestedWith: boolean;
  extraHeadersJson: string;
  requestBody: string;
  maintainCookies: boolean;
}

interface DebugRegexState {
  pattern: string;
  flagI: boolean;
  flagM: boolean;
  flagS: boolean;
}

interface DebugHistoryEntry {
  ts: string;
  sentCookie: string;
  mergedCookie: string | null;
  status: number;
  durationMs: number;
}

interface RegexMatch {
  index: number;
  match: string;
  groups: Array<string | undefined>;
  named: Record<string, string | undefined>;
}

interface RegexInfo {
  invalidMessage: string | null;
  matches: RegexMatch[];
  truncated: boolean;
  summary: string;
  summaryClass: string;
}

interface DebugSnapshot {
  form: DebugFormState;
  response: {
    metaText: string;
    outputText: string;
    currentResponseBody: string;
    kitchenParserData: unknown;
    activeResponseTab: ResponseTab;
    activeKitchenParserTab: KitchenTab;
  };
  regex: DebugRegexState;
  cookieTracking: {
    maintainedCookie: string;
  };
  history: DebugHistoryEntry[];
}

const STORAGE_KEY = 'farmrpg_debug_dashboard_state_v1';
const styles = `
  :root {
    --bg: #f4f6f8;
    --panel: #ffffff;
    --ink: #1d2630;
    --muted: #5a6b7c;
    --accent: #0f6b8f;
    --accent-2: #2f7d32;
    --danger: #a63030;
    --border: #d8dee6;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Avenir Next', 'Segoe UI', sans-serif;
    background: linear-gradient(140deg, #e8eff4 0%, #f7f8f9 45%, #e8f1e6 100%);
    color: var(--ink);
  }
  button, input, select, textarea { font: inherit; }
  .wrap {
    max-width: 1024px;
    margin: 0 auto;
    padding: 1.25rem;
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 16px;
    box-shadow: 0 10px 24px rgba(12, 24, 36, 0.08);
    padding: 1rem;
  }
  h1 {
    margin: 0;
    font-size: 1.4rem;
  }
  .subtitle {
    margin-top: 0.35rem;
    color: var(--muted);
  }
  .warn {
    margin-top: 0.75rem;
    padding: 0.65rem;
    border-left: 4px solid #d69e2e;
    background: #fff6e2;
    border-radius: 8px;
    color: #704f12;
  }
  .grid {
    margin-top: 1rem;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.35rem;
    font-size: 0.9rem;
    color: var(--muted);
  }
  input, select, textarea {
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0.5rem 0.6rem;
    background: #fff;
    color: var(--ink);
  }
  textarea {
    min-height: 120px;
    resize: vertical;
  }
  .row-wide {
    grid-column: 1 / -1;
  }
  .actions {
    display: flex;
    gap: 0.55rem;
    flex-wrap: wrap;
    margin-top: 0.8rem;
  }
  button {
    border: 0;
    border-radius: 999px;
    padding: 0.55rem 0.95rem;
    font-weight: 700;
    cursor: pointer;
  }
  .btn-primary { background: var(--accent); color: white; }
  .btn-muted { background: #dfe9ee; }
  .btn-soft { background: #e9f0e2; }
  .btn-danger { background: #f7e8e8; color: #7a1f1f; }
  .status {
    margin-top: 0.9rem;
    font-size: 0.95rem;
    color: var(--muted);
  }
  .status.error { color: var(--danger); }
  .meta {
    margin-top: 0.7rem;
    padding: 0.65rem;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #f8fafc;
    white-space: pre-wrap;
  }
  .response-tabs {
    margin-top: 0.9rem;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    background: #fff;
  }
  .response-tab-list,
  .parser-subtabs {
    display: flex;
    gap: 0;
  }
  .response-tab-list {
    border-bottom: 1px solid var(--border);
    background: #f0f4f8;
  }
  .response-tab,
  .parser-subtab {
    border-radius: 0;
    background: transparent;
    font-weight: 700;
  }
  .response-tab {
    color: var(--muted);
    padding: 0.7rem 0.95rem;
    border-right: 1px solid var(--border);
  }
  .response-tab.active {
    background: #fff;
    color: var(--accent);
  }
  .parser-subtabs {
    border-bottom: 1px solid var(--border);
    background: #152330;
  }
  .parser-subtab {
    color: #8eacbf;
    padding: 0.55rem 0.8rem;
    border-right: 1px solid #243746;
    font-size: 0.84rem;
  }
  .parser-subtab.active {
    background: #0d1822;
    color: #dbe7f3;
  }
  .output,
  .parser-output {
    margin: 0;
    border: 0;
    border-radius: 0;
    background: #0d1822;
    color: #dbe7f3;
    padding: 0.85rem;
    white-space: pre-wrap;
    word-break: break-word;
    min-height: 180px;
    max-height: 48vh;
    overflow: auto;
  }
  .output { background: #101923; }
  .small {
    font-size: 0.82rem;
    color: var(--muted);
  }
  .toggle-row {
    display: flex;
    align-items: center;
    padding: 0.3rem 0;
  }
  .toggle-label {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    cursor: pointer;
    font-size: 0.9rem;
    color: var(--ink);
    user-select: none;
  }
  .toggle-switch {
    position: relative;
    display: inline-block;
    width: 40px;
    height: 22px;
    flex-shrink: 0;
  }
  .toggle-switch input { opacity: 0; width: 0; height: 0; }
  .toggle-slider {
    position: absolute;
    inset: 0;
    background: #c8d2db;
    border-radius: 22px;
    transition: background 0.2s;
  }
  .toggle-slider::before {
    content: '';
    position: absolute;
    height: 16px;
    width: 16px;
    left: 3px;
    top: 3px;
    background: white;
    border-radius: 50%;
    transition: transform 0.2s;
  }
  .toggle-switch input:checked + .toggle-slider { background: var(--accent-2); }
  .toggle-switch input:checked + .toggle-slider::before { transform: translateX(18px); }
  .history-panel,
  .regex-panel {
    margin-top: 0.9rem;
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
  }
  .history-header,
  .regex-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.55rem 0.85rem;
    background: #f0f4f8;
    border-bottom: 1px solid var(--border);
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--muted);
  }
  .history-list,
  .regex-results {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .history-list {
    max-height: 280px;
    overflow-y: auto;
    padding: 0.5rem 0.75rem;
  }
  .cookie-entry {
    padding: 0.45rem 0.65rem;
    border-radius: 8px;
    background: #f8fafc;
    border: 1px solid var(--border);
    font-size: 0.84rem;
    line-height: 1.5;
  }
  .cookie-entry.has-changes {
    border-left: 3px solid var(--accent-2);
    background: #f2fbf3;
  }
  .ce-time,
  .ce-dur,
  .ce-nochange { color: var(--muted); }
  .ce-status.ok { color: var(--accent-2); }
  .ce-status.err { color: var(--danger); }
  .ce-changes { margin: 0.2rem 0 0 0; padding: 0 0 0 1.1rem; }
  .ce-old { color: var(--danger); font-family: monospace; font-size: 0.9em; }
  .ce-new { color: var(--accent-2); font-family: monospace; font-size: 0.9em; }
  .regex-controls {
    display: flex;
    gap: 0.5rem;
    align-items: stretch;
    padding: 0.65rem 0.85rem;
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .regex-input-wrap {
    display: flex;
    flex: 1;
    align-items: center;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: #fff;
    overflow: hidden;
    min-width: 200px;
  }
  .regex-slash {
    padding: 0 0.35rem 0 0.55rem;
    color: var(--muted);
    font-family: monospace;
    font-size: 1.05rem;
    user-select: none;
    line-height: 1;
  }
  .regex-input {
    flex: 1;
    border: 0;
    outline: 0;
    padding: 0.5rem 0.25rem;
    font-family: monospace;
    font-size: 0.93rem;
    background: transparent;
    min-width: 0;
  }
  .regex-input.invalid { color: var(--danger); }
  .regex-flags-wrap {
    display: flex;
    align-items: center;
    border-left: 1px solid var(--border);
    padding: 0 0.55rem 0 0.35rem;
    gap: 0.35rem;
    background: #f8fafc;
  }
  .regex-flag {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.82rem;
    color: var(--muted);
    cursor: pointer;
    font-family: monospace;
    font-weight: 700;
  }
  .regex-flag input { cursor: pointer; margin: 0; }
  .regex-summary {
    padding: 0.4rem 0.85rem;
    font-size: 0.85rem;
    color: var(--muted);
    border-bottom: 1px solid var(--border);
  }
  .regex-summary.has-matches { color: var(--accent-2); font-weight: 700; }
  .regex-summary.no-matches { color: var(--danger); }
  .regex-results {
    max-height: 320px;
    overflow-y: auto;
    padding: 0.55rem 0.85rem;
    background: #101923;
  }
  .regex-match {
    border: 1px solid #2a3a4a;
    border-radius: 8px;
    overflow: visible;
    font-size: 0.82rem;
  }
  .rm-header {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.3rem 0.6rem;
    background: #182430;
    color: #7ca7c8;
    font-family: monospace;
  }
  .rm-index { font-weight: 700; color: #a0c4e0; }
  .rm-offset { color: #4a6a84; font-size: 0.8rem; }
  .rm-body {
    padding: 0.35rem 0.6rem;
    background: #0e1923;
    white-space: pre-wrap;
    word-break: break-word;
    overflow-wrap: anywhere;
    line-height: 1.45;
  }
  .rm-full { color: #c5e5a0; font-family: monospace; }
  .rm-groups { margin-top: 0.25rem; }
  .rm-group {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-family: monospace;
    font-size: 0.8rem;
    line-height: 1.45;
  }
  .rm-gname { color: #7ca7c8; flex-shrink: 0; }
  .rm-gval { color: #e8d080; word-break: break-word; overflow-wrap: anywhere; white-space: pre-wrap; }
  .rm-gnil { color: #4a6a84; font-style: italic; }
`;

function getInitialData(): DebugPageInitialData {
  return (
    (window.__INITIAL_DATA__ as DebugPageInitialData | undefined) ?? {
      baseUrl: 'https://farmrpg.com',
      kitchenPath: '/kitchen.php',
    }
  );
}

function loadSnapshot(defaultForm: DebugFormState): DebugSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      throw new Error('No snapshot');
    }
    const parsed = JSON.parse(raw) as Partial<DebugSnapshot>;
    const savedKitchenTab = parsed.response?.activeKitchenParserTab;
    const activeKitchenParserTab: KitchenTab =
      savedKitchenTab === 'overview' ||
      savedKitchenTab === 'actions' ||
      savedKitchenTab === 'status' ||
      savedKitchenTab === 'countdowns'
        ? savedKitchenTab
        : 'overview';
    return {
      form: {
        ...defaultForm,
        ...(parsed.form ?? {}),
      },
      response: {
        metaText: parsed.response?.metaText || 'No request run yet.',
        outputText:
          parsed.response?.outputText || 'Raw response will appear here.',
        currentResponseBody: parsed.response?.currentResponseBody || '',
        kitchenParserData: parsed.response?.kitchenParserData ?? null,
        activeResponseTab: parsed.response?.activeResponseTab || 'raw',
        activeKitchenParserTab,
      },
      regex: {
        pattern: parsed.regex?.pattern || '',
        flagI: Boolean(parsed.regex?.flagI),
        flagM: Boolean(parsed.regex?.flagM),
        flagS: Boolean(parsed.regex?.flagS),
      },
      cookieTracking: {
        maintainedCookie:
          parsed.cookieTracking?.maintainedCookie ||
          (parsed.form?.maintainCookies ? parsed.form.sessionCookie || '' : ''),
      },
      history: Array.isArray(parsed.history) ? parsed.history.slice(-200) : [],
    };
  } catch {
    return {
      form: defaultForm,
      response: {
        metaText: 'No request run yet.',
        outputText: 'Raw response will appear here.',
        currentResponseBody: '',
        kitchenParserData: null,
        activeResponseTab: 'raw',
        activeKitchenParserTab: 'overview',
      },
      regex: {
        pattern: '',
        flagI: false,
        flagM: false,
        flagS: false,
      },
      cookieTracking: {
        maintainedCookie: '',
      },
      history: [],
    };
  }
}

function parseCookies(str: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of str.split(';')) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    map.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
  return map;
}

function diffCookies(before: Map<string, string>, after: Map<string, string>) {
  const changes: Array<{ name: string; from: string | null; to: string }> = [];
  after.forEach((value, name) => {
    const previous = before.get(name);
    if (previous !== value) {
      changes.push({
        name,
        from: before.has(name) ? (previous ?? null) : null,
        to: value,
      });
    }
  });
  return changes;
}

function trunc(value: string | null): string {
  if (!value) return '(none)';
  return value.length > 10 ? `${value.slice(0, 10)}...` : value;
}

function formatJson(value: unknown, fallback: unknown): string {
  return JSON.stringify(value ?? fallback, null, 2);
}

function getRegexInfo(responseBody: string, regex: DebugRegexState): RegexInfo {
  if (!regex.pattern) {
    return {
      invalidMessage: null,
      matches: [],
      truncated: false,
      summary:
        'Enter a pattern and click Match, or type to match in real time.',
      summaryClass: 'regex-summary',
    };
  }

  if (!responseBody) {
    return {
      invalidMessage: null,
      matches: [],
      truncated: false,
      summary: 'No response body yet — run a fetch first.',
      summaryClass: 'regex-summary',
    };
  }

  let expression: RegExp;
  try {
    const flags = `g${regex.flagI ? 'i' : ''}${regex.flagM ? 'm' : ''}${regex.flagS ? 's' : ''}`;
    expression = new RegExp(regex.pattern, flags);
  } catch (error) {
    return {
      invalidMessage:
        error instanceof Error ? error.message : 'Invalid regular expression',
      matches: [],
      truncated: false,
      summary: `Invalid regex: ${error instanceof Error ? error.message : 'Unknown error'}`,
      summaryClass: 'regex-summary no-matches',
    };
  }

  const matches: RegexMatch[] = [];
  const maxMatches = 500;
  let match = expression.exec(responseBody);
  while (match) {
    matches.push({
      index: match.index,
      match: match[0],
      groups: Array.from(match).slice(1),
      named: match.groups ?? {},
    });

    if (!expression.global || matches.length >= maxMatches) {
      break;
    }
    if (match[0].length === 0) {
      expression.lastIndex += 1;
    }
    match = expression.exec(responseBody);
  }

  if (matches.length === 0) {
    return {
      invalidMessage: null,
      matches,
      truncated: false,
      summary: 'No matches found.',
      summaryClass: 'regex-summary no-matches',
    };
  }

  const truncated = matches.length >= maxMatches;
  return {
    invalidMessage: null,
    matches,
    truncated,
    summary: `${matches.length} match${matches.length === 1 ? '' : 'es'}${truncated ? ` (capped at ${maxMatches})` : ''} in ${responseBody.length} chars`,
    summaryClass: 'regex-summary has-matches',
  };
}

function App() {
  const initialData = getInitialData();
  const defaultForm: DebugFormState = {
    baseUrl: initialData.baseUrl,
    path: initialData.kitchenPath,
    method: 'GET',
    timeoutMs: '15000',
    sessionCookie: '',
    accept: '*/*',
    xRequestedWith: true,
    extraHeadersJson: '',
    requestBody: '',
    maintainCookies: false,
  };

  const snapshot = loadSnapshot(defaultForm);
  const [form, setForm] = useState<DebugFormState>(snapshot.form);
  const [metaText, setMetaText] = useState(snapshot.response.metaText);
  const [outputText, setOutputText] = useState(snapshot.response.outputText);
  const [currentResponseBody, setCurrentResponseBody] = useState(
    snapshot.response.currentResponseBody,
  );
  const [kitchenParserData, setKitchenParserData] = useState<unknown>(
    snapshot.response.kitchenParserData,
  );
  const [activeResponseTab, setActiveResponseTab] = useState<ResponseTab>(
    snapshot.response.activeResponseTab,
  );
  const [activeKitchenParserTab, setActiveKitchenParserTab] =
    useState<KitchenTab>(snapshot.response.activeKitchenParserTab);
  const [regex, setRegex] = useState<DebugRegexState>(snapshot.regex);
  const [maintainedCookie, setMaintainedCookie] = useState(
    snapshot.cookieTracking.maintainedCookie,
  );
  const [history, setHistory] = useState<DebugHistoryEntry[]>(snapshot.history);
  const [status, setStatus] = useState({ text: 'Ready.', error: false });
  const [busy, setBusy] = useState(false);

  const regexInfo = useMemo(
    () => getRegexInfo(currentResponseBody, regex),
    [currentResponseBody, regex],
  );

  useEffect(() => {
    const snapshotToStore: DebugSnapshot = {
      form,
      response: {
        metaText,
        outputText,
        currentResponseBody,
        kitchenParserData,
        activeResponseTab,
        activeKitchenParserTab,
      },
      regex,
      cookieTracking: {
        maintainedCookie,
      },
      history,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshotToStore));
    } catch {
      // Ignore local-only persistence failures.
    }
  }, [
    activeKitchenParserTab,
    activeResponseTab,
    currentResponseBody,
    form,
    history,
    kitchenParserData,
    maintainedCookie,
    metaText,
    outputText,
    regex,
  ]);

  function log(message: string, error = false): void {
    setStatus({ text: stamp(message), error });
  }

  function updateForm<K extends keyof DebugFormState>(
    key: K,
    value: DebugFormState[K],
  ): void {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'sessionCookie' && next.maintainCookies) {
        setMaintainedCookie(next.sessionCookie.trim());
      }
      if (key === 'maintainCookies') {
        if (value) {
          setMaintainedCookie(current.sessionCookie.trim());
          log('Cookie tracking enabled. Cookies auto-update after each fetch.');
        } else {
          setMaintainedCookie('');
          log('Cookie tracking disabled.');
        }
      }
      return next;
    });
  }

  async function runFetch(): Promise<void> {
    setBusy(true);
    setMetaText('Waiting for response metadata...');
    setOutputText('Waiting for raw body...');
    log('Sending request...');

    const payload = {
      baseUrl: form.baseUrl.trim(),
      path: form.path.trim(),
      method: form.method,
      timeoutMs: Number(form.timeoutMs || '15000'),
      sessionCookie:
        form.maintainCookies && maintainedCookie
          ? maintainedCookie
          : form.sessionCookie.trim(),
      accept: form.accept.trim(),
      xRequestedWith: form.xRequestedWith,
      extraHeadersJson: form.extraHeadersJson.trim(),
      requestBody: form.requestBody,
    };
    const sentCookie = payload.sessionCookie;

    try {
      const result = await runDebugFetch(payload);

      setMetaText(JSON.stringify(result.meta, null, 2));
      setOutputText(result.rawBody || '');
      setCurrentResponseBody(result.rawBody || '');
      setKitchenParserData(result.parsers?.kitchen ?? null);
      log(`Request complete. Status ${result.meta.status}.`);

      const mergedCookie = result.mergedCookie || null;
      if (form.maintainCookies) {
        if (mergedCookie) {
          setMaintainedCookie(mergedCookie);
          setForm((current) => ({ ...current, sessionCookie: mergedCookie }));
        } else if (!maintainedCookie && sentCookie) {
          setMaintainedCookie(sentCookie);
        }
      }

      setHistory((current) => {
        const next = [
          ...current,
          {
            ts: new Date().toLocaleTimeString(),
            sentCookie: sentCookie || '',
            mergedCookie,
            status: result.meta.status,
            durationMs: result.meta.durationMs,
          },
        ];
        return next.slice(-200);
      });
    } catch (error) {
      log(error instanceof Error ? error.message : 'Debug fetch failed', true);
    } finally {
      setBusy(false);
    }
  }

  function fillKitchenDefaults(): void {
    setForm((current) => ({
      ...current,
      baseUrl: initialData.baseUrl,
      path: initialData.kitchenPath,
      method: 'GET',
      accept: '*/*',
      xRequestedWith: true,
      extraHeadersJson: '{"Referer":"https://farmrpg.com"}',
      requestBody: '',
    }));
    log('Kitchen defaults loaded.');
  }

  function clearResponse(): void {
    setMetaText('No request run yet.');
    setOutputText('Raw response will appear here.');
    setCurrentResponseBody('');
    setKitchenParserData(null);
    log('Cleared response output.');
  }

  function clearHistory(): void {
    setHistory([]);
    log('Cookie history cleared.');
  }

  function resetSavedState(): void {
    localStorage.removeItem(STORAGE_KEY);
    setForm(defaultForm);
    setMetaText('No request run yet.');
    setOutputText('Raw response will appear here.');
    setCurrentResponseBody('');
    setKitchenParserData(null);
    setRegex({ pattern: '', flagI: false, flagM: false, flagS: false });
    setHistory([]);
    setMaintainedCookie('');
    setActiveResponseTab('raw');
    setActiveKitchenParserTab('overview');
    log('Saved dashboard state reset.');
  }

  const kitchenOverviewText = formatJson(
    kitchenParserData && (kitchenParserData as any).kitchenOverview,
    { note: 'No kitchen overview available.' },
  );
  const kitchenActionsText = formatJson(
    kitchenParserData && (kitchenParserData as any).actionAvailability,
    { note: 'No action availability output available.' },
  );
  const kitchenStatusText = formatJson(
    kitchenParserData && (kitchenParserData as any).kitchenStatus,
    { note: 'No kitchen status available.' },
  );
  const kitchenCountdownText = formatJson(
    kitchenParserData
      ? {
          countdownCount: (kitchenParserData as any).countdownCount,
          countdowns: (kitchenParserData as any).countdowns,
        }
      : null,
    { note: 'No countdown matches available.' },
  );

  return (
    <>
      <style>{styles}</style>
      <main className="wrap">
        <section className="panel">
          <h1>FarmRPG Debug Dashboard</h1>
          <p className="subtitle">
            Manually configure auth and request parameters, run a fetch from the
            server, and inspect the raw response.
          </p>
          <div className="warn">
            Use this only in a trusted local environment. Session cookies
            entered here are sent to your local API server.
          </div>

          <div className="grid">
            <label>
              Base URL
              <input
                value={form.baseUrl}
                onChange={(event) =>
                  updateForm('baseUrl', event.currentTarget.value)
                }
                type="url"
              />
            </label>
            <label>
              Path
              <input
                value={form.path}
                onChange={(event) =>
                  updateForm('path', event.currentTarget.value)
                }
                type="text"
              />
            </label>
            <label>
              Method
              <select
                value={form.method}
                onChange={(event) =>
                  updateForm('method', event.currentTarget.value as DebugMethod)
                }
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
            </label>
            <label>
              Timeout (ms)
              <input
                value={form.timeoutMs}
                onChange={(event) =>
                  updateForm('timeoutMs', event.currentTarget.value)
                }
                type="number"
                min="1000"
                max="60000"
              />
            </label>
            <label className="row-wide">
              Session Cookie
              <textarea
                value={form.sessionCookie}
                onChange={(event) =>
                  updateForm('sessionCookie', event.currentTarget.value)
                }
                placeholder="PHPSESSID=...; other=..."
              />
            </label>
            <label>
              Accept Header
              <input
                value={form.accept}
                onChange={(event) =>
                  updateForm('accept', event.currentTarget.value)
                }
                type="text"
              />
            </label>
            <label>
              X-Requested-With
              <select
                value={String(form.xRequestedWith)}
                onChange={(event) =>
                  updateForm(
                    'xRequestedWith',
                    event.currentTarget.value === 'true',
                  )
                }
              >
                <option value="true">Enabled (XMLHttpRequest)</option>
                <option value="false">Disabled</option>
              </select>
            </label>
            <label className="row-wide">
              Extra Headers JSON
              <textarea
                value={form.extraHeadersJson}
                onChange={(event) =>
                  updateForm('extraHeadersJson', event.currentTarget.value)
                }
                placeholder='{"Referer": "https://farmrpg.com"}'
              />
            </label>
            <label className="row-wide">
              Request Body (for POST)
              <textarea
                value={form.requestBody}
                onChange={(event) =>
                  updateForm('requestBody', event.currentTarget.value)
                }
                placeholder="Optional request payload"
              />
            </label>
            <div className="toggle-row row-wide">
              <label className="toggle-label">
                <span className="toggle-switch">
                  <input
                    checked={form.maintainCookies}
                    onChange={(event) =>
                      updateForm('maintainCookies', event.currentTarget.checked)
                    }
                    type="checkbox"
                  />
                  <span className="toggle-slider"></span>
                </span>
                Maintain Cookies — automatically apply Set-Cookie changes back
                into the session cookie after each fetch, simulating service
                behavior
              </label>
            </div>
          </div>

          <div className="actions">
            <button
              className="btn-primary"
              type="button"
              onClick={() => void runFetch()}
              disabled={busy}
            >
              Run Fetch
            </button>
            <button
              className="btn-muted"
              type="button"
              onClick={fillKitchenDefaults}
            >
              Fill Kitchen Defaults
            </button>
            <button className="btn-soft" type="button" onClick={clearResponse}>
              Clear Response
            </button>
            <button
              className="btn-danger"
              type="button"
              onClick={resetSavedState}
            >
              Reset Saved State
            </button>
          </div>

          <div className={`status${status.error ? ' error' : ''}`}>
            {status.text}
          </div>
          <pre className="meta">{metaText}</pre>

          <div className="response-tabs">
            <div className="response-tab-list">
              <button
                className={`response-tab${activeResponseTab === 'raw' ? ' active' : ''}`}
                type="button"
                onClick={() => setActiveResponseTab('raw')}
              >
                Raw
              </button>
              <button
                className={`response-tab${activeResponseTab === 'kitchen' ? ' active' : ''}`}
                type="button"
                onClick={() => setActiveResponseTab('kitchen')}
              >
                Kitchen
              </button>
            </div>
            {activeResponseTab === 'raw' ? (
              <pre className="output">{outputText}</pre>
            ) : (
              <div>
                <div className="parser-subtabs">
                  {(
                    [
                      'overview',
                      'actions',
                      'status',
                      'countdowns',
                    ] as KitchenTab[]
                  ).map((tab) => (
                    <button
                      key={tab}
                      className={`parser-subtab${activeKitchenParserTab === tab ? ' active' : ''}`}
                      type="button"
                      onClick={() => setActiveKitchenParserTab(tab)}
                    >
                      {tab === 'overview'
                        ? 'Overview'
                        : tab === 'actions'
                          ? 'Actions'
                          : tab === 'status'
                            ? 'Status'
                            : 'Countdowns'}
                    </button>
                  ))}
                </div>
                <pre className="parser-output">
                  {activeKitchenParserTab === 'overview'
                    ? kitchenOverviewText
                    : activeKitchenParserTab === 'actions'
                      ? kitchenActionsText
                      : activeKitchenParserTab === 'status'
                        ? kitchenStatusText
                        : kitchenCountdownText}
                </pre>
              </div>
            )}
          </div>
          <p className="small">
            Raw body output is truncated at 200KB to keep the page responsive.
          </p>

          <div className="regex-panel">
            <div className="regex-header">Response Parser</div>
            <div className="regex-controls">
              <div className="regex-input-wrap">
                <span className="regex-slash">/</span>
                <input
                  className={`regex-input${regexInfo.invalidMessage ? ' invalid' : ''}`}
                  type="text"
                  placeholder="pattern"
                  autoComplete="off"
                  spellCheck={false}
                  value={regex.pattern}
                  onChange={(event) =>
                    setRegex((current) => ({
                      ...current,
                      pattern: event.currentTarget.value,
                    }))
                  }
                />
                <span className="regex-slash">/</span>
                <div className="regex-flags-wrap">
                  <label className="regex-flag">
                    <input
                      type="checkbox"
                      checked={regex.flagI}
                      onChange={(event) =>
                        setRegex((current) => ({
                          ...current,
                          flagI: event.currentTarget.checked,
                        }))
                      }
                    />{' '}
                    i
                  </label>
                  <label className="regex-flag">
                    <input
                      type="checkbox"
                      checked={regex.flagM}
                      onChange={(event) =>
                        setRegex((current) => ({
                          ...current,
                          flagM: event.currentTarget.checked,
                        }))
                      }
                    />{' '}
                    m
                  </label>
                  <label className="regex-flag">
                    <input
                      type="checkbox"
                      checked={regex.flagS}
                      onChange={(event) =>
                        setRegex((current) => ({
                          ...current,
                          flagS: event.currentTarget.checked,
                        }))
                      }
                    />{' '}
                    s
                  </label>
                </div>
              </div>
              <button
                className="btn-primary"
                type="button"
                onClick={() => undefined}
              >
                Match
              </button>
              <button
                className="btn-soft"
                type="button"
                onClick={() =>
                  setRegex({
                    pattern: '',
                    flagI: false,
                    flagM: false,
                    flagS: false,
                  })
                }
              >
                Clear
              </button>
            </div>
            <div className={regexInfo.summaryClass}>{regexInfo.summary}</div>
            {regexInfo.matches.length > 0 ? (
              <div className="regex-results">
                {regexInfo.matches.map((match, index) => {
                  const namedKeys = Object.keys(match.named);
                  const hasCaptures = match.groups.length > 0;
                  return (
                    <div
                      className="regex-match"
                      key={`${match.index}-${index}`}
                    >
                      <div className="rm-header">
                        <span className="rm-index">#{index + 1}</span>
                        <span className="rm-offset">offset {match.index}</span>
                      </div>
                      <div className="rm-body">
                        <span className="rm-full">{match.match}</span>
                        {hasCaptures ? (
                          <div className="rm-groups">
                            {namedKeys.length > 0
                              ? namedKeys.map((key) => (
                                  <div className="rm-group" key={key}>
                                    <span className="rm-gname">❯ {key}:</span>
                                    {match.named[key] === undefined ? (
                                      <span className="rm-gnil">
                                        (no match)
                                      </span>
                                    ) : (
                                      <span className="rm-gval">
                                        {match.named[key]}
                                      </span>
                                    )}
                                  </div>
                                ))
                              : match.groups.map((group, groupIndex) => (
                                  <div className="rm-group" key={groupIndex}>
                                    <span className="rm-gname">
                                      ❯ ${groupIndex + 1}:
                                    </span>
                                    {group === undefined ? (
                                      <span className="rm-gnil">
                                        (no match)
                                      </span>
                                    ) : (
                                      <span className="rm-gval">{group}</span>
                                    )}
                                  </div>
                                ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          {history.length > 0 ? (
            <div className="history-panel">
              <div className="history-header">
                <span>Cookie History</span>
                <button
                  className="btn-muted"
                  type="button"
                  onClick={clearHistory}
                >
                  Clear
                </button>
              </div>
              <div className="history-list">
                {[...history].reverse().map((entry, index) => {
                  const before = parseCookies(entry.sentCookie || '');
                  const after = parseCookies(
                    entry.mergedCookie ?? entry.sentCookie,
                  );
                  const changes = diffCookies(before, after);
                  return (
                    <div
                      className={`cookie-entry${changes.length ? ' has-changes' : ''}`}
                      key={`${entry.ts}-${index}`}
                    >
                      <span className="ce-time">[{entry.ts}] </span>
                      <span
                        className={`ce-status ${entry.status < 400 ? 'ok' : 'err'}`}
                      >
                        {entry.status}
                      </span>{' '}
                      <span className="ce-dur">{entry.durationMs}ms</span>
                      {changes.length === 0 ? (
                        <span className="ce-nochange"> no cookie changes</span>
                      ) : (
                        <ul className="ce-changes">
                          {changes.map((change) => (
                            <li key={change.name}>
                              <b>{change.name}</b>:{' '}
                              {change.from === null ? (
                                <>
                                  (new){' '}
                                  <span className="ce-new">
                                    {trunc(change.to)}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="ce-old">
                                    {trunc(change.from)}
                                  </span>{' '}
                                  -&gt;{' '}
                                  <span className="ce-new">
                                    {trunc(change.to)}
                                  </span>
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing root element');
}

createRoot(root).render(<App />);
