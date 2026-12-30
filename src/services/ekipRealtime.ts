import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr';
import { API_BASE_URL } from '@/src/services/grpc/config';
import { sessionStorage } from '@/src/services/grpc/sessionStorage';
import type { RealtimeNotificationPayload } from '@/src/features/notifications/services/notificationService';

export interface RealtimeChatMessagePayload {
  conversationId: string;
  messageId: string;
  senderId: string;
  previewText: string;
  createdAtUtc: string;
}

export interface EkipRealtimeHandlers {
  onNotification: (payload: RealtimeNotificationPayload) => void;
  onChatMessage: (payload: RealtimeChatMessagePayload) => void;
  onReconnected: () => void;
}

let connection: HubConnection | null = null;
let handlers: EkipRealtimeHandlers | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleQueue: Promise<void> = Promise.resolve();
let connectedUserId: string | null = null;
let startingUserId: string | null = null;
let eventHandlersRegistered = false;
let stoppingIntentionally = false;
let lastNegotiationError: string | undefined;
let lastHttpWarning: string | undefined;

function enqueueLifecycle<T>(operation: () => Promise<T>): Promise<T> {
  const result = lifecycleQueue.then(operation, operation);
  lifecycleQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function stopConnection(): Promise<void> {
  clearHeartbeat();
  connectedUserId = null;
  startingUserId = null;
  const hub = connection;
  if (!hub || hub.state === HubConnectionState.Disconnected) return;
  await hub.stop().catch(() => {});
}

// SignalR logs both the failed negotiation and its wrapper on every retry.
// Expo LogBox retains a separate entry for each timestamped console error.
function logSignalR(level: LogLevel, message: string) {
  if (level < LogLevel.Warning) return;
  if (level === LogLevel.Warning && message.startsWith('Error from HTTP request.')) {
    if (message === lastHttpWarning) return;
    lastHttpWarning = message;
  }
  if (message.startsWith('Failed to complete negotiation with the server:')) {
    if (message === lastNegotiationError) return;
    lastNegotiationError = message;
    if (/Failed to fetch|Network request failed|NetworkError|Load failed/i.test(message)) {
      // The transport already reported the network failure before negotiation.
      if (!lastHttpWarning || !message.includes(lastHttpWarning.slice('Error from HTTP request. '.length, -1))) {
        console.warn('[SignalR]', message);
      }
      return;
    }
  } else if (lastNegotiationError && message.startsWith('Failed to start the connection:') &&
    message.includes(lastNegotiationError)) {
    return;
  }
  if (level >= LogLevel.Error) console.error('[SignalR]', message);
  else console.warn('[SignalR]', message);
}

function clearHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

function startHeartbeat() {
  lastNegotiationError = undefined;
  lastHttpWarning = undefined;
  clearHeartbeat();
  if (stoppingIntentionally || !connection || connection.state !== HubConnectionState.Connected) return;
  heartbeatTimer = setInterval(() => {
    if (connection?.state === HubConnectionState.Connected) {
      void connection.invoke('Heartbeat').catch(() => {});
    }
  }, 30_000);
}

function getConnection(): HubConnection {
  if (!connection) {
    connection = new HubConnectionBuilder()
      .withUrl(`${API_BASE_URL}/hubs/ekip`, {
        accessTokenFactory: () => {
          const session = sessionStorage.getCachedSession();
          const expectedUserId = connectedUserId ?? startingUserId;
          return session?.userId && session.userId === expectedUserId ? session.accessToken : '';
        },
        withCredentials: false,
      })
      .configureLogging({ log: logSignalR })
      .withAutomaticReconnect()
      .build();
  }

  if (!eventHandlersRegistered) {
    connection.on('notification_received', (payload: RealtimeNotificationPayload) => handlers?.onNotification(payload));
    connection.on('chat_message_received', (payload: RealtimeChatMessagePayload) => handlers?.onChatMessage(payload));
    connection.onreconnecting(clearHeartbeat);
    connection.onreconnected(() => {
      startHeartbeat();
      handlers?.onReconnected();
    });
    connection.onclose(() => {
      clearHeartbeat();
      if (!stoppingIntentionally && sessionStorage.getCachedSession()?.accessToken && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void startEkipRealtime(handlers ?? undefined);
        }, 3000);
      }
    });
    eventHandlersRegistered = true;
  }

  return connection;
}

export function startEkipRealtime(nextHandlers?: EkipRealtimeHandlers): Promise<void> {
  const session = sessionStorage.getCachedSession();
  if (!session?.accessToken || !session.userId) return Promise.resolve();

  return enqueueLifecycle(async () => {
    const activeSession = sessionStorage.getCachedSession();
    if (!activeSession?.accessToken || !activeSession.userId) return;
    if (connectedUserId && connectedUserId !== activeSession.userId) {
      stoppingIntentionally = true;
      await stopConnection();
    }
    if (nextHandlers) handlers = nextHandlers;
    stoppingIntentionally = false;
    const hub = getConnection();
    if (hub.state !== HubConnectionState.Disconnected) {
      connectedUserId = activeSession.userId;
      return;
    }
    try {
      startingUserId = activeSession.userId;
      await hub.start();
      startingUserId = null;
      const currentSession = sessionStorage.getCachedSession();
      if (currentSession?.userId !== activeSession.userId) {
        stoppingIntentionally = true;
        await stopConnection();
        return;
      }
      connectedUserId = activeSession.userId;
      startHeartbeat();
    } catch {
      startingUserId = null;
      clearHeartbeat();
      if (!stoppingIntentionally && sessionStorage.getCachedSession()?.accessToken && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void startEkipRealtime(handlers ?? undefined);
        }, 3000);
      }
    }
  });
}

export function stopEkipRealtime(): Promise<void> {
  stoppingIntentionally = true;
  lastNegotiationError = undefined;
  lastHttpWarning = undefined;
  handlers = null;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  clearHeartbeat();
  return enqueueLifecycle(async () => {
    stoppingIntentionally = true;
    await stopConnection();
  });
}

export function isEkipRealtimeConnected(): boolean {
  return connection?.state === HubConnectionState.Connected;
}
