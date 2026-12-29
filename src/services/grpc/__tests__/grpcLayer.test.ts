import assert from 'node:assert/strict';
import test from 'node:test';
import { Code, ConnectError, createContextValues } from '@connectrpc/connect';
import type { UnaryRequest, UnaryResponse } from '@connectrpc/connect';
import { UserGrpc } from '../generated/User_pb';
import { createAuthInterceptor, isPublicAuthMethod } from '../authInterceptor';
import { GrpcApiError, parseGrpcError } from '../errorMapper';
import type { AuthSession } from '../sessionStorage';

function makeUnaryReq(methodName: keyof typeof UserGrpc.method, accessAuth?: string): UnaryRequest {
  const method = UserGrpc.method[methodName];
  const header = new Headers();
  if (accessAuth) {
    header.set('authorization', accessAuth);
  }
  return {
    stream: false,
    service: UserGrpc,
    method,
    requestMethod: 'POST',
    url: `http://localhost:5195/${UserGrpc.typeName}/${method.name}`,
    signal: new AbortController().signal,
    header,
    contextValues: createContextValues(),
    message: {} as never,
  };
}

function makeUnaryRes(methodName: keyof typeof UserGrpc.method): UnaryResponse {
  return {
    stream: false,
    service: UserGrpc,
    method: UserGrpc.method[methodName],
    header: new Headers(),
    trailer: new Headers(),
    message: {} as never,
  };
}

test('parseGrpcError extracts x-error-code, metadata, and maps localized message', () => {
  const trailers = new Headers({
    'x-error-code': 'AUTH.INVALID_CREDENTIALS',
    'x-error-metadata': JSON.stringify({ remainingAttempts: 2 }),
  });
  const err = new ConnectError('bad creds', Code.Unauthenticated, trailers);

  const parsedFa = parseGrpcError(err, 'fa');
  assert.ok(parsedFa instanceof GrpcApiError);
  assert.equal(parsedFa.errorCode, 'AUTH.INVALID_CREDENTIALS');
  assert.deepEqual(parsedFa.metadata, { remainingAttempts: 2 });
  assert.equal(parsedFa.isUnauthenticated, true);
  assert.equal(parsedFa.isNetworkError, false);
  assert.equal(parsedFa.message, 'نام کاربری یا رمز عبور اشتباه است.');

  const parsedEn = parseGrpcError(err, 'en');
  assert.equal(parsedEn.message, 'Invalid username or password.');
});

test('parseGrpcError parses x-errors-json validation list when x-error-code is absent', () => {
  const escapedJson = JSON.stringify([
    { code: 'USER.USERNAME_TAKEN', message: 'نام کاربری قبلاً انتخاب شده است.' },
  ]).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

  const trailers = new Headers({
    'x-errors-json': escapedJson,
  });
  const err = new ConnectError('validation failed', Code.InvalidArgument, trailers);

  const parsed = parseGrpcError(err, 'fa');
  assert.equal(parsed.validationErrors.length, 1);
  assert.equal(parsed.validationErrors[0].code, 'USER.USERNAME_TAKEN');
  assert.equal(parsed.message, 'نام کاربری قبلاً انتخاب شده است.');
});

test('parseGrpcError detects network and timeout failures', () => {
  const timeoutErr = new ConnectError('deadline', Code.DeadlineExceeded);
  const parsedTimeout = parseGrpcError(timeoutErr, 'fa');
  assert.equal(parsedTimeout.isNetworkError, true);
  assert.equal(parsedTimeout.errorCode, 'NETWORK.TIMEOUT');

  const fetchErr = new TypeError('Network request failed');
  const parsedFetch = parseGrpcError(fetchErr, 'en');
  assert.equal(parsedFetch.isNetworkError, true);
  assert.equal(parsedFetch.errorCode, 'NETWORK.UNAVAILABLE');
});

test('isPublicAuthMethod skips Login and RefreshToken but protects GetUserProfile', () => {
  assert.equal(isPublicAuthMethod(UserGrpc.typeName, 'Login'), true);
  assert.equal(isPublicAuthMethod(UserGrpc.typeName, 'RefreshToken'), true);
  assert.equal(isPublicAuthMethod(UserGrpc.typeName, 'RequestOtp'), true);
  assert.equal(isPublicAuthMethod(UserGrpc.typeName, 'GetUserProfile'), false);
});

test('authInterceptor performs single-flight refresh for concurrent Unauthenticated calls', async () => {
  let session: AuthSession | null = {
    userId: 'u1',
    sessionId: 's1',
    accessToken: 'expired-access',
    refreshToken: 'valid-refresh',
    accessTokenExpiresAtMs: Date.now() + 300_000,
    refreshTokenExpiresAtMs: Date.now() + 86_400_000,
    tokenVersion: 1,
  };

  let refreshCalls = 0;
  let refreshedHookCount = 0;

  const interceptor = createAuthInterceptor({
    getSession: () => session,
    refreshSession: async (rt) => {
      refreshCalls += 1;
      assert.equal(rt, 'valid-refresh');
      await new Promise((r) => setTimeout(r, 20));
      return {
        userId: 'u1',
        sessionId: 's1',
        accessToken: 'fresh-access',
        refreshToken: 'fresh-refresh',
        accessTokenExpiresAtMs: Date.now() + 900_000,
        refreshTokenExpiresAtMs: Date.now() + 86_400_000,
        tokenVersion: 2,
      };
    },
    saveSession: async (nextSession) => {
      session = nextSession;
    },
    clearSession: async () => {
      session = null;
    },
    onSessionRefreshed: () => {
      refreshedHookCount += 1;
    },
  });

  const handler = interceptor(async (req) => {
    const auth = req.header.get('authorization');
    if (auth === 'Bearer expired-access') {
      throw new ConnectError('expired', Code.Unauthenticated);
    }
    assert.equal(auth, 'Bearer fresh-access');
    return makeUnaryRes('getUserProfile');
  });

  const results = await Promise.all([
    handler(makeUnaryReq('getUserProfile')),
    handler(makeUnaryReq('getUserProfile')),
    handler(makeUnaryReq('getUserProfile')),
  ]);

  assert.equal(results.length, 3);
  assert.equal(refreshCalls, 1);
  assert.equal(refreshedHookCount, 1);
  assert.equal(session?.accessToken, 'fresh-access');
});

test('authInterceptor clears session and triggers onUnauthorized when refresh fails', async () => {
  let session: AuthSession | null = {
    userId: 'u1',
    sessionId: 's1',
    accessToken: 'expired-access',
    refreshToken: 'revoked-refresh',
    accessTokenExpiresAtMs: Date.now() + 300_000,
    refreshTokenExpiresAtMs: Date.now() + 86_400_000,
    tokenVersion: 1,
  };

  let unauthorizedCalled = 0;

  const interceptor = createAuthInterceptor({
    getSession: () => session,
    refreshSession: async () => {
      throw new ConnectError('revoked', Code.Unauthenticated);
    },
    saveSession: async (nextSession) => {
      session = nextSession;
    },
    clearSession: async () => {
      session = null;
    },
    onUnauthorized: () => {
      unauthorizedCalled += 1;
    },
  });

  const handler = interceptor(async () => {
    throw new ConnectError('expired', Code.Unauthenticated);
  });

  await assert.rejects(() => handler(makeUnaryReq('getUserProfile')), (err: unknown) => {
    return err instanceof ConnectError && err.code === Code.Unauthenticated;
  });

  assert.equal(session, null);
  assert.equal(unauthorizedCalled, 1);
});

test('transient refresh failures preserve the session and propagate the network error', async () => {
  for (const code of [Code.Unavailable, Code.DeadlineExceeded, Code.Internal]) {
    const session: AuthSession = {
      userId: 'u1', sessionId: 's1', accessToken: 'expired', refreshToken: 'valid',
      accessTokenExpiresAtMs: 1, refreshTokenExpiresAtMs: Date.now() + 60_000, tokenVersion: 1,
    };
    const failure = new ConnectError('temporary', code);
    const handler = createAuthInterceptor({
      getSession: () => session,
      refreshSession: async () => { throw failure; },
      saveSession: async () => assert.fail(),
      clearSession: async () => assert.fail(),
      onUnauthorized: () => assert.fail(),
    })(async () => assert.fail());
    await assert.rejects(() => handler(makeUnaryReq('getUserProfile')), (err) => err === failure);
  }
});

test('second-factor login and username lookup are public, security settings are private', () => {
  assert.ok(isPublicAuthMethod(UserGrpc.typeName, 'CompleteTwoFactorLogin'));
  assert.ok(isPublicAuthMethod(UserGrpc.typeName, 'CheckUsernameAvailability'));
  assert.ok(!isPublicAuthMethod(UserGrpc.typeName, 'GetSecuritySettings'));
});
