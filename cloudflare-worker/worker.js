/**
 * Cloudflare Worker для фоновых Web Push уведомлений (iPhone PWA / Safari / Chrome)
 * Приложение «Забота о здоровье»
 *
 * Нулевая настройка (без CLI и без npm-пакетов):
 * 1. Создайте KV Namespace с именем ZABOTA_KV (Storage & Databases -> KV).
 * 2. Создайте Worker -> Edit Code -> вставьте весь этот файл целиком -> Deploy.
 * 3. В настройках Worker -> Settings -> Bindings добавьте KV namespace: Variable name = ZABOTA_KV.
 * 4. В настройках Worker -> Settings -> Triggers добавьте Cron Trigger: * * * * * (каждую минуту).
 */

const VAPID_KV_KEY = '__vapid_keys_v1__';
const DEFAULT_VAPID_SUBJECT = 'mailto:s.agafonov@e1.ru';
const SUB_PREFIX = 'sub:';
const SUB_INDEX_KEY = '__sub_index_v1__';
const SENT_PREFIX = 'sent:';
const SUBSCRIPTION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 дней
const SENT_DEDUP_TTL_SECONDS = 60 * 60 * 48; // 48 часов
const CRON_LOOKBACK_MS = 5 * 60 * 1000; // 5 минут на случай задержки тика Cron
const CRON_LOOKAHEAD_MS = 20 * 1000; // 20 секунд вперёд, чтобы не ждать следующую минуту

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const encoder = new TextEncoder();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str) {
  const normalized = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function concatBytes(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hmacSha256(keyBytes, dataBytes) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, dataBytes);
  return new Uint8Array(sig);
}

async function hkdfExpandSingleBlock(prkBytes, infoBytes, length) {
  const input = concatBytes(infoBytes, new Uint8Array([0x01]));
  const full = await hmacSha256(prkBytes, input);
  return full.slice(0, length);
}

export async function generateVapidKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  return {
    publicKey: base64UrlEncode(rawPublic),
    privateJwk,
  };
}

async function getOrCreateVapidKeys(env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK) {
    return {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateJwk:
        typeof env.VAPID_PRIVATE_JWK === 'string'
          ? JSON.parse(env.VAPID_PRIVATE_JWK)
          : env.VAPID_PRIVATE_JWK,
    };
  }

  const cached = await env.ZABOTA_KV.get(VAPID_KV_KEY, 'json');
  if (cached && cached.publicKey && cached.privateJwk) {
    return cached;
  }

  const generated = await generateVapidKeyPair();
  await env.ZABOTA_KV.put(VAPID_KV_KEY, JSON.stringify(generated));
  return generated;
}

export async function createVapidJwt(
  audience,
  vapidKeys,
  subject = DEFAULT_VAPID_SUBJECT,
  nowSeconds = Math.floor(Date.now() / 1000)
) {
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        aud: audience,
        exp: nowSeconds + 12 * 3600,
        iat: Math.max(0, nowSeconds - 10),
        sub: subject,
      })
    )
  );
  const unsigned = `${header}.${payload}`;
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    vapidKeys.privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      encoder.encode(unsigned)
    )
  );
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

/**
 * RFC 8291 (aes128gcm) Web Push payload encryption using pure Web Crypto API.
 */
export async function encryptWebPushPayload(subscription, payloadObjectOrString) {
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!p256dh || !auth) {
    throw new Error('Subscription keys (p256dh, auth) are required');
  }

  const uaPublicBytes = base64UrlDecode(p256dh);
  const authSecretBytes = base64UrlDecode(auth);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));

  const sharedSecretBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256
  );
  const sharedSecretBytes = new Uint8Array(sharedSecretBits);

  // Step 1: PRK_key = HMAC-SHA-256(authSecret, ecdhSecret) -> IKM = HKDF-Expand(PRK_key, "WebPush: info\0" || ua_public || as_public, 32)
  const prkKey = await hmacSha256(authSecretBytes, sharedSecretBytes);
  const keyInfo = concatBytes(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hkdfExpandSingleBlock(prkKey, keyInfo, 32);

  // Step 2: salt (16 bytes) -> PRK = HMAC-SHA-256(salt, ikm) -> CEK (16 bytes) & NONCE (12 bytes)
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandSingleBlock(
    prk,
    encoder.encode('Content-Encoding: aes128gcm\0'),
    16
  );
  const nonce = await hkdfExpandSingleBlock(
    prk,
    encoder.encode('Content-Encoding: nonce\0'),
    12
  );

  const jsonText =
    typeof payloadObjectOrString === 'string'
      ? payloadObjectOrString
      : JSON.stringify(payloadObjectOrString);
  const plaintext = encoder.encode(jsonText);
  const paddedPlaintext = concatBytes(plaintext, new Uint8Array([0x02]));

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      aesKey,
      paddedPlaintext
    )
  );

  // RFC 8188 header: salt (16) || rs (4 bytes BE = 4096) || idlen (1 byte = 65) || keyid (65)
  const rsBytes = new Uint8Array([0x00, 0x00, 0x10, 0x00]);
  const idLenBytes = new Uint8Array([asPublicBytes.length]);

  return concatBytes(salt, rsBytes, idLenBytes, asPublicBytes, ciphertext);
}

async function sendWebPushMessage(subscription, payload, vapidKeys, subject) {
  const endpointUrl = new URL(subscription.endpoint);
  const jwt = await createVapidJwt(endpointUrl.origin, vapidKeys, subject);
  const encryptedBody = await encryptWebPushPayload(subscription, payload);

  const response = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '3600',
      Urgency: 'high',
      Authorization: `vapid t=${jwt}, k=${vapidKeys.publicKey}`,
    },
    body: encryptedBody,
  });

  return response;
}

export function selectDueAlarms(alarms, nowMs) {
  if (!Array.isArray(alarms)) return [];
  return alarms.filter((alarm) => {
    const ts = Number(alarm?.fireAtTimestamp);
    if (!Number.isFinite(ts)) return false;
    return ts <= nowMs + CRON_LOOKAHEAD_MS && ts >= nowMs - CRON_LOOKBACK_MS;
  });
}

function sanitizeAlarms(alarms) {
  if (!Array.isArray(alarms)) return [];
  return alarms
    .filter(
      (a) =>
        a &&
        typeof a.key === 'string' &&
        typeof a.title === 'string' &&
        Number.isFinite(Number(a.fireAtTimestamp))
    )
    .slice(0, 120)
    .map((a) => ({
      key: String(a.key).slice(0, 160),
      doseKey: String(a.doseKey || '').slice(0, 160),
      fireAtTimestamp: Number(a.fireAtTimestamp),
      title: String(a.title).slice(0, 140),
      body: String(a.body || '').slice(0, 240),
    }));
}

async function listAllSubscriptionKeys(kv) {
  const keys = [];
  let cursor;
  do {
    const res = await kv.list({ prefix: SUB_PREFIX, cursor });
    for (const item of res.keys) {
      if (item.name !== SUB_INDEX_KEY) {
        keys.push(item.name);
      }
    }
    cursor = res.list_complete ? undefined : res.cursor;
  } while (cursor);
  return keys;
}

export async function getSubscriptionDeviceIds(kv) {
  const index = await kv.get(SUB_INDEX_KEY, 'json');
  if (Array.isArray(index)) {
    return index;
  }
  // Однократный переход: при первом запуске строим индекс из существующих ключей
  const keys = await listAllSubscriptionKeys(kv);
  const ids = keys.map((k) => k.replace(SUB_PREFIX, '')).filter(Boolean);
  await kv.put(SUB_INDEX_KEY, JSON.stringify(ids));
  return ids;
}

export async function addDeviceToIndex(kv, deviceId) {
  const ids = await getSubscriptionDeviceIds(kv);
  if (!ids.includes(deviceId)) {
    ids.push(deviceId);
    await kv.put(SUB_INDEX_KEY, JSON.stringify(ids));
  }
}

export async function removeDeviceFromIndex(kv, deviceId) {
  const ids = await getSubscriptionDeviceIds(kv);
  const next = ids.filter((id) => id !== deviceId);
  if (next.length !== ids.length) {
    await kv.put(SUB_INDEX_KEY, JSON.stringify(next));
  }
}

export async function runScheduledPushDispatch(env, nowMs = Date.now()) {
  if (!env?.ZABOTA_KV) {
    return { checked: 0, sent: 0, error: 'ZABOTA_KV binding missing' };
  }

  const vapidKeys = await getOrCreateVapidKeys(env);
  const subject = env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
  const deviceIds = await getSubscriptionDeviceIds(env.ZABOTA_KV);

  let sent = 0;
  let expiredRemoved = 0;

  for (const deviceId of deviceIds) {
    const subKey = `${SUB_PREFIX}${deviceId}`;
    const record = await env.ZABOTA_KV.get(subKey, 'json');
    if (!record?.subscription?.endpoint) {
      if (!record) {
        await removeDeviceFromIndex(env.ZABOTA_KV, deviceId);
      }
      continue;
    }

    const due = selectDueAlarms(record.alarms, nowMs);
    for (const alarm of due) {
      const dedupKey = `${SENT_PREFIX}${record.deviceId}:${alarm.key}`;
      const alreadySent = await env.ZABOTA_KV.get(dedupKey);
      if (alreadySent) continue;

      const pushRes = await sendWebPushMessage(
        record.subscription,
        {
          title: alarm.title,
          body: alarm.body,
          tag: `med_${alarm.doseKey || alarm.key}`,
          url: './',
        },
        vapidKeys,
        subject
      );

      if (pushRes.status === 404 || pushRes.status === 410) {
        await env.ZABOTA_KV.delete(subKey);
        await removeDeviceFromIndex(env.ZABOTA_KV, deviceId);
        expiredRemoved++;
        break;
      }

      if (pushRes.ok) {
        await env.ZABOTA_KV.put(dedupKey, '1', {
          expirationTtl: SENT_DEDUP_TTL_SECONDS,
        });
        sent++;
      }
    }
  }

  return {
    checked: deviceIds.length,
    sent,
    expiredRemoved,
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (!env?.ZABOTA_KV) {
      return jsonResponse(
        {
          ok: false,
          error:
            'Не привязано хранилище ZABOTA_KV. В Cloudflare откройте Settings -> Bindings -> Add KV namespace с именем ZABOTA_KV.',
        },
        500
      );
    }

    try {
      if (request.method === 'GET' && (path === '/' || path === '/health')) {
        return jsonResponse({
          ok: true,
          service: 'zabota-web-push',
          kvReady: true,
          now: Date.now(),
        });
      }

      if (request.method === 'GET' && path === '/vapid-public-key') {
        const vapid = await getOrCreateVapidKeys(env);
        return jsonResponse({
          ok: true,
          publicKey: vapid.publicKey,
        });
      }

      if (request.method === 'POST' && path === '/subscribe') {
        const body = await request.json();
        const deviceId = String(body?.deviceId || '').trim();
        const subscription = body?.subscription;
        if (!deviceId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
          return jsonResponse({ ok: false, error: 'Invalid deviceId or PushSubscription' }, 400);
        }

        const alarms = sanitizeAlarms(body?.alarms);
        await env.ZABOTA_KV.put(
          `${SUB_PREFIX}${deviceId}`,
          JSON.stringify({
            deviceId,
            subscription,
            alarms,
            updatedAt: Date.now(),
          }),
          { expirationTtl: SUBSCRIPTION_TTL_SECONDS }
        );
        await addDeviceToIndex(env.ZABOTA_KV, deviceId);

        return jsonResponse({
          ok: true,
          scheduledCount: alarms.length,
        });
      }

      if (request.method === 'POST' && path === '/unsubscribe') {
        const body = await request.json();
        const deviceId = String(body?.deviceId || '').trim();
        if (!deviceId) {
          return jsonResponse({ ok: false, error: 'deviceId required' }, 400);
        }
        await env.ZABOTA_KV.delete(`${SUB_PREFIX}${deviceId}`);
        await removeDeviceFromIndex(env.ZABOTA_KV, deviceId);
        return jsonResponse({ ok: true });
      }

      if (request.method === 'POST' && path === '/test') {
        const body = await request.json();
        let subscription = body?.subscription;
        const deviceId = String(body?.deviceId || '').trim();

        if (!subscription?.endpoint && deviceId) {
          const saved = await env.ZABOTA_KV.get(`${SUB_PREFIX}${deviceId}`, 'json');
          subscription = saved?.subscription;
        }

        if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
          return jsonResponse({ ok: false, error: 'Подписка не найдена. Сначала нажмите «Подключить уведомления».' }, 400);
        }

        const vapid = await getOrCreateVapidKeys(env);
        const subject = env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
        const pushRes = await sendWebPushMessage(
          subscription,
          {
            title: 'Проверка уведомлений: Забота о здоровье',
            body: 'Отлично! Фоновые Push-уведомления через Cloudflare работают.',
            tag: `zabota_test_${Date.now()}`,
            url: './',
          },
          vapid,
          subject
        );

        const pushStatus = pushRes.status;
        if (!pushRes.ok) {
          const detail = await pushRes.text().catch(() => '');
          return jsonResponse(
            {
              ok: false,
              pushStatus,
              error: `Push-сервер ответил ${pushStatus}${detail ? `: ${detail}` : ''}`,
            },
            502
          );
        }

        return jsonResponse({
          ok: true,
          pushStatus,
        });
      }

      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: err instanceof Error ? err.message : 'Internal worker error',
        },
        500
      );
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduledPushDispatch(env, event?.scheduledTime || Date.now()));
  },
};
