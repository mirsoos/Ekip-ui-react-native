import {
  HubConnectionBuilder,
  HubConnectionState,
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
let startPromise: Promise<void> | null = null;
let eventHandlersRegistered = false;
let stoppingIntentionally = false;

function clearHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

function startHeartbeat() {
  clearHeartbeat();
  if (!connection || connection.state !== HubConnectionState.Connected) return;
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
        accessTokenFactory: () => sessionStorage.getCachedSession()?.accessToken ?? '',
        withCredentials: false,
      })
      .withAutomaticReconnect()
      .build();
  }

  if (!eventHandlersRegistered) {
    connection.on('notification_received', (payload: RealtimeNotificationPayload) => handlers?.onNotification(payload));
    connection.on('chat_message_received', (payload: RealtimeChatMessagePayload) => handlers?.onChatMessage(payload));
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

export async function startEkipRealtime(nextHandlers?: EkipRealtimeHandlers): Promise<void> {
  if (nextHandlers) handlers = nextHandlers;
  stoppingIntentionally = false;
  if (!sessionStorage.getCachedSession()?.accessToken) return;
  const hub = getConnection();
  if (hub.state !== HubConnectionState.Disconnected) return;
  if (startPromise) return startPromise;

  startPromise = hub.start()
    .then(() => startHeartbeat())
    .catch(() => {
      clearHeartbeat();
      if (sessionStorage.getCachedSession()?.accessToken && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void startEkipRealtime(handlers ?? undefined);
        }, 3000);
      }
    })
    .finally(() => { startPromise = null; });
  return startPromise;
}

export async function stopEkipRealtime(): Promise<void> {
  stoppingIntentionally = true;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  clearHeartbeat();
  const hub = connection;
  if (!hub || hub.state === HubConnectionState.Disconnected) return;
  await hub.stop().catch(() => {});
}

export function isEkipRealtimeConnected(): boolean {
  return connection?.state === HubConnectionState.Connected;
}
