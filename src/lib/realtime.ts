import {
  createSeenEventTracker,
  parseRealtimeEventPayload,
  type RealtimeEventMessage,
} from '../shared/realtimeEvents';

interface RealtimeClientOptions {
  onEvent: (event: RealtimeEventMessage) => void;
  onSyncNeeded?: () => void;
}

export function connectRealtimeClient({
  onEvent,
  onSyncNeeded,
}: RealtimeClientOptions): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let sse: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let catchupPollTimer: number | null = null;
  let reconnectAttempts = 0;
  let catchupInFlight = false;
  let lastSeq = 0;
  const seen = createSeenEventTracker(250);

  const dispatchEvent = (evt: RealtimeEventMessage) => {
    if (typeof evt.seq === 'number' && evt.seq > lastSeq) {
      lastSeq = evt.seq;
    }
    if (!seen.markAndCheckNew(evt.eventId)) return;
    onEvent(evt);
  };

  const runCatchup = async () => {
    if (closed || catchupInFlight) return;
    catchupInFlight = true;
    try {
      const res = await fetch(
        `/api/events?mode=catchup&since=${encodeURIComponent(String(lastSeq))}`,
        {
          credentials: 'same-origin',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        }
      );
      if (!res.ok || closed) return;
      const payload = (await res.json()) as {
        latestSeq?: number;
        events?: unknown[];
      };
      if (Array.isArray(payload.events)) {
        for (const item of payload.events) {
          const evt = parseRealtimeEventPayload(JSON.stringify(item));
          if (evt) dispatchEvent(evt);
        }
      }
      if (typeof payload.latestSeq === 'number' && payload.latestSeq > lastSeq) {
        lastSeq = payload.latestSeq;
      }
    } catch {
      // Ignore transient catchup network failures
    } finally {
      catchupInFlight = false;
    }
  };

  const startCatchupPolling = () => {
    if (closed || catchupPollTimer !== null) return;
    catchupPollTimer = window.setInterval(() => {
      if (!closed && document.visibilityState === 'visible') {
        void runCatchup();
      }
    }, 4000);
  };

  const startSseFallback = () => {
    if (closed) return;
    startCatchupPolling();
    if (sse || typeof EventSource === 'undefined') return;

    const url =
      lastSeq > 0
        ? `/api/events?since=${encodeURIComponent(String(lastSeq))}`
        : '/api/events';

    try {
      const source = new EventSource(url, { withCredentials: true });
      sse = source;

      source.addEventListener('connected', (msg) => {
        try {
          const data = JSON.parse((msg as MessageEvent).data) as { seq?: number };
          if (typeof data.seq === 'number' && data.seq > lastSeq) {
            lastSeq = data.seq;
          }
        } catch {
          // Ignore malformed connected frame
        }
      });

      source.addEventListener('fund_event', (msg) => {
        const evt = parseRealtimeEventPayload(String((msg as MessageEvent).data || ''));
        if (evt) dispatchEvent(evt);
      });

      source.onerror = () => {
        if (!closed) {
          void runCatchup();
        }
      };
    } catch {
      // Catchup polling remains active if EventSource fails in restricted WebViews
    }
  };

  const scheduleWsReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const delayMs = Math.min(15000, 1000 * Math.pow(2, reconnectAttempts));
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connectWebSocket();
    }, delayMs);
  };

  const connectWebSocket = () => {
    if (closed) return;
    if (typeof WebSocket === 'undefined') {
      startSseFallback();
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let opened = false;

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      startSseFallback();
      return;
    }

    ws.onopen = () => {
      opened = true;
      reconnectAttempts = 0;
      if (lastSeq > 0) {
        void runCatchup();
      } else {
        onSyncNeeded?.();
      }
    };

    ws.onmessage = (msg) => {
      const raw = typeof msg.data === 'string' ? msg.data : '';
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { type?: string; seq?: number };
        if (parsed.type === 'connected') {
          if (typeof parsed.seq === 'number' && parsed.seq > lastSeq) {
            lastSeq = parsed.seq;
          }
          return;
        }
      } catch {
        return;
      }

      const evt = parseRealtimeEventPayload(raw);
      if (evt) dispatchEvent(evt);
    };

    ws.onerror = () => {
      // Handled cleanly in onclose
    };

    ws.onclose = () => {
      ws = null;
      if (closed) return;
      if (!opened) {
        // Serverless hosts (e.g. Vercel) reject WS upgrades before open; switch straight to SSE + catchup polling
        startSseFallback();
        return;
      }
      scheduleWsReconnect();
    };
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && !closed) {
      void runCatchup();
    }
  };

  const handleOnline = () => {
    if (!closed) {
      void runCatchup();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOnline);
  connectWebSocket();

  return () => {
    closed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('online', handleOnline);
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (catchupPollTimer !== null) {
      window.clearInterval(catchupPollTimer);
      catchupPollTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
      ws = null;
    }
    if (sse) {
      sse.close();
      sse = null;
    }
  };
}
