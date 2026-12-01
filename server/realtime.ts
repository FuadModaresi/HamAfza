import crypto from 'node:crypto';
import type http from 'node:http';
import type { Response } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  getLatestRealtimeSeq,
  getUserBySessionToken,
  insertRealtimeEvent,
} from './db.ts';
import { dbGet, getPgPool, isPostgresMode } from './dbClient.ts';
import {
  createSeenEventTracker,
  parseRealtimeEventPayload,
  type RealtimeEventKind,
  type RealtimeEventMessage,
  type RealtimeEventType,
} from '../src/shared/realtimeEvents.ts';

const SESSION_COOKIE_NAME = 'hamafza_session';
const PG_REALTIME_CHANNEL = 'hamafza_realtime';

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

const wsClientsByUser = new Map<string, Set<AuthedSocket>>();
const sseClientsByUser = new Map<string, Set<Response>>();
const locallyEmittedTracker = createSeenEventTracker(500);
let pgListenerStarted = false;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return true;
  const hostHeader =
    (Array.isArray(req.headers['x-forwarded-host'])
      ? req.headers['x-forwarded-host'][0]
      : req.headers['x-forwarded-host']) || req.headers.host;
  if (!hostHeader) return false;
  try {
    const parsed = new URL(originHeader);
    return parsed.host === hostHeader;
  } catch {
    return false;
  }
}

function deliverToLocalClients(event: RealtimeEventMessage, targetUserIds: readonly string[]): void {
  const serialized = JSON.stringify(event);
  const sseChunk = `id: ${event.seq ?? event.eventId}\nevent: fund_event\ndata: ${serialized}\n\n`;

  for (const userId of targetUserIds) {
    const sockets = wsClientsByUser.get(userId);
    if (sockets) {
      for (const ws of sockets) {
        if (ws.readyState === ws.OPEN) {
          try {
            ws.send(serialized);
          } catch {
            // Ignore transient socket send error
          }
        }
      }
    }

    const sseSet = sseClientsByUser.get(userId);
    if (sseSet) {
      for (const res of sseSet) {
        try {
          res.write(sseChunk);
        } catch {
          // Ignore closed response stream
        }
      }
    }
  }
}

export function registerSseClient(userId: string, res: Response): () => void {
  let set = sseClientsByUser.get(userId);
  if (!set) {
    set = new Set();
    sseClientsByUser.set(userId, set);
  }
  set.add(res);

  return () => {
    const existing = sseClientsByUser.get(userId);
    if (!existing) return;
    existing.delete(res);
    if (existing.size === 0) {
      sseClientsByUser.delete(userId);
    }
  };
}

export async function emitFundRealtimeEvent(params: {
  type: RealtimeEventType;
  fundId: string;
  kind: RealtimeEventKind;
  targetUserIds: readonly string[];
  drawId?: string;
  actorUserId?: string;
}): Promise<void> {
  const uniqueTargets = Array.from(new Set(params.targetUserIds.filter(Boolean)));
  if (uniqueTargets.length === 0) return;

  const eventId = `evt-${crypto.randomUUID()}`;
  const timestamp = new Date().toISOString();

  let seq = 0;
  try {
    seq = await insertRealtimeEvent({
      eventId,
      type: params.type,
      fundId: params.fundId,
      kind: params.kind,
      drawId: params.drawId,
      targetUserIds: uniqueTargets,
      actorUserId: params.actorUserId,
      createdAt: timestamp,
    });
  } catch (err) {
    console.error('Failed to persist realtime event:', err);
  }

  const event: RealtimeEventMessage = {
    seq,
    eventId,
    type: params.type,
    fundId: params.fundId,
    kind: params.kind,
    drawId: params.drawId,
    actorUserId: params.actorUserId,
    timestamp,
  };

  locallyEmittedTracker.markAndCheckNew(eventId);
  deliverToLocalClients(event, uniqueTargets);

  if (isPostgresMode() && getPgPool()) {
    const notifyPayload = JSON.stringify({ event, targetUserIds: uniqueTargets });
    if (Buffer.byteLength(notifyPayload, 'utf8') < 7500) {
      await dbGet('SELECT pg_notify(?, ?)', PG_REALTIME_CHANNEL, notifyPayload).catch(() => {});
    }
  }
}

async function ensurePostgresListenerStarted(): Promise<void> {
  if (pgListenerStarted || !isPostgresMode()) return;
  const pool = getPgPool();
  if (!pool) return;
  pgListenerStarted = true;

  try {
    const client = await pool.connect();
    client.on('notification', (msg) => {
      if (msg.channel !== PG_REALTIME_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as {
          event?: unknown;
          targetUserIds?: unknown;
        };
        const event = parsed.event
          ? parseRealtimeEventPayload(JSON.stringify(parsed.event))
          : null;
        if (!event || !Array.isArray(parsed.targetUserIds)) return;
        if (!locallyEmittedTracker.markAndCheckNew(event.eventId)) return;
        const targets = parsed.targetUserIds.map(String).filter(Boolean);
        deliverToLocalClients(event, targets);
      } catch {
        // Ignore malformed pg_notify payload
      }
    });
    client.on('error', () => {
      pgListenerStarted = false;
      try {
        client.release(true);
      } catch {
        // Ignore release error
      }
    });
    await client.query(`LISTEN ${PG_REALTIME_CHANNEL}`);
  } catch {
    pgListenerStarted = false;
  }
}

export function attachRealtimeWebSocketServer(httpServer: http.Server): void {
  const wss = new WebSocketServer({ noServer: true });

  const heartbeat = setInterval(() => {
    for (const sockets of wsClientsByUser.values()) {
      for (const ws of sockets) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        try {
          ws.ping();
        } catch {
          // Ignore ping failures
        }
      }
    }
  }, 25000);
  heartbeat.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  wss.on('connection', async (ws: AuthedSocket, userId: string) => {
    ws.userId = userId;
    ws.isAlive = true;

    let set = wsClientsByUser.get(userId);
    if (!set) {
      set = new Set();
      wsClientsByUser.set(userId, set);
    }
    set.add(ws);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('close', () => {
      const existing = wsClientsByUser.get(userId);
      if (!existing) return;
      existing.delete(ws);
      if (existing.size === 0) {
        wsClientsByUser.delete(userId);
      }
    });

    try {
      await ensurePostgresListenerStarted();
      const seq = await getLatestRealtimeSeq();
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'connected', seq }));
      }
    } catch {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'connected', seq: 0 }));
      }
    }
  });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname !== '/ws') {
        return;
      }

      if (!isOriginAllowed(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      const user = rawToken ? await getUserBySessionToken(rawToken) : null;
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, user.id);
      });
    } catch {
      socket.destroy();
    }
  });
}
