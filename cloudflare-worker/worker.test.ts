import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64UrlDecode,
  base64UrlEncode,
  concatBytes,
  createVapidJwt,
  encryptWebPushPayload,
  generateVapidKeyPair,
  runScheduledPushDispatch,
  selectDueAlarms,
  getSubscriptionDeviceIds,
  addDeviceToIndex,
  removeDeviceFromIndex,
} from './worker.js';

async function hmacSha256(keyBytes: Uint8Array, dataBytes: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', key, dataBytes as unknown as BufferSource)
  );
}

async function hkdfExpandSingle(prk: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const sig = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  return sig.slice(0, len);
}

test('RFC 8291 aes128gcm encryption round-trips cleanly with a real User Agent keypair', async () => {
  const uaKeys = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const uaPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));

  const subscription = {
    endpoint: 'https://web.push.apple.com/mock-endpoint',
    keys: {
      p256dh: base64UrlEncode(uaPublicRaw),
      auth: base64UrlEncode(authSecret),
    },
  };

  const payload = {
    title: 'Время приёма: Конкор',
    body: '5 мг (1 шт.) · Утром (в 08:00)',
    tag: 'med_1',
    url: './',
  };

  const encrypted = await encryptWebPushPayload(subscription, payload);

  // Parse RFC 8188 header: salt[16] | rs[4] | idlen[1] | asPublic[idlen] | ciphertext
  const salt = encrypted.slice(0, 16);
  const rs = new DataView(encrypted.buffer, encrypted.byteOffset + 16, 4).getUint32(0, false);
  const idlen = encrypted[20];
  assert.equal(rs, 4096);
  assert.equal(idlen, 65);
  const asPublicRaw = encrypted.slice(21, 21 + idlen);
  const ciphertext = encrypted.slice(21 + idlen);

  const asPubKey = await crypto.subtle.importKey(
    'raw',
    asPublicRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedBits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, uaKeys.privateKey, 256)
  );
  const encoder = new TextEncoder();
  const prkKey = await hmacSha256(authSecret, sharedBits);
  const ikm = await hkdfExpandSingle(
    prkKey,
    concatBytes(encoder.encode('WebPush: info\0'), uaPublicRaw, asPublicRaw),
    32
  );
  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandSingle(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpandSingle(prk, encoder.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek as unknown as BufferSource,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const decryptedPadded = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce as unknown as BufferSource, tagLength: 128 },
      aesKey,
      ciphertext as unknown as BufferSource
    )
  );
  assert.equal(decryptedPadded[decryptedPadded.length - 1], 0x02);
  const decoded = JSON.parse(new TextDecoder().decode(decryptedPadded.slice(0, -1)));
  assert.deepEqual(decoded, payload);
});

test('VAPID JWT signs and verifies with generated ES256 keypair', async () => {
  const vapid = await generateVapidKeyPair();
  const jwt = await createVapidJwt('https://web.push.apple.com', vapid, 'mailto:test@example.com', 1700000000);
  const [headerB64, payloadB64, sigB64] = jwt.split('.');
  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
  assert.equal(header.alg, 'ES256');
  assert.equal(payload.aud, 'https://web.push.apple.com');

  const pubKey = await crypto.subtle.importKey(
    'raw',
    base64UrlDecode(vapid.publicKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pubKey,
    base64UrlDecode(sigB64),
    new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  );
  assert.equal(valid, true);
});

test('selectDueAlarms catches current and slightly delayed cron window without future drift', () => {
  const now = 1_700_000_000_000;
  const alarms = [
    { key: 'too_old', fireAtTimestamp: now - 6 * 60_000, title: 'Old' },
    { key: 'due_recent', fireAtTimestamp: now - 60_000, title: 'Recent' },
    { key: 'due_now', fireAtTimestamp: now + 5_000, title: 'Now' },
    { key: 'future', fireAtTimestamp: now + 120_000, title: 'Future' },
  ];
  const due = selectDueAlarms(alarms, now);
  assert.deepEqual(
    due.map((a) => a.key),
    ['due_recent', 'due_now']
  );
});

test('runScheduledPushDispatch sends once and deduplicates across consecutive cron ticks', async () => {
  const store = new Map<string, string>();
  const mockKv = {
    async get(key: string, type?: string) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key: string, value: string) {
      store.set(key, String(value));
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list({ prefix }: { prefix: string }) {
      const keys: Array<{ name: string }> = [];
      for (const name of store.keys()) {
        if (name.startsWith(prefix)) keys.push({ name });
      }
      return { keys, list_complete: true };
    },
  };

  const uaKeys = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const uaPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeys.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const now = Date.now();

  store.set(
    'sub:iphone_1',
    JSON.stringify({
      deviceId: 'iphone_1',
      subscription: {
        endpoint: 'https://web.push.apple.com/test-sub',
        keys: {
          p256dh: base64UrlEncode(uaPublicRaw),
          auth: base64UrlEncode(authSecret),
        },
      },
      alarms: [
        {
          key: 'dose_1',
          doseKey: 'dose_1',
          fireAtTimestamp: now,
          title: 'Время приёма: Бисопролол',
          body: '2.5 мг · Утром',
        },
      ],
    })
  );

  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetchCalls++;
    assert.equal(url, 'https://web.push.apple.com/test-sub');
    const headers = (init?.headers || {}) as Record<string, string>;
    assert.equal(headers['Content-Encoding'], 'aes128gcm');
    assert.match(headers.Authorization, /^vapid t=.*, k=/);
    return new Response(null, { status: 201 });
  };

  try {
    const first = await runScheduledPushDispatch({ ZABOTA_KV: mockKv }, now);
    assert.deepEqual(first, { checked: 1, sent: 1, expiredRemoved: 0 });
    assert.equal(fetchCalls, 1);

    const second = await runScheduledPushDispatch({ ZABOTA_KV: mockKv }, now + 60_000);
    assert.deepEqual(second, { checked: 1, sent: 0, expiredRemoved: 0 });
    assert.equal(fetchCalls, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('sub_index operates with 0 list calls on subsequent reads and manages devices properly', async () => {
  const store = new Map<string, string>();
  let listCalls = 0;
  const mockKv = {
    async get(key: string, type?: string) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key: string, value: string) {
      store.set(key, String(value));
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list() {
      listCalls++;
      return { keys: [], list_complete: true };
    },
  };

  // Pre-seed index as would happen on subscribe
  await addDeviceToIndex(mockKv as any, 'iphone_user_1');
  assert.equal(listCalls, 1); // Only 1 migration list when index is empty

  // Subsequent lookups and additions do NOT call list
  const ids1 = await getSubscriptionDeviceIds(mockKv as any);
  assert.deepEqual(ids1, ['iphone_user_1']);
  assert.equal(listCalls, 1); // Still 1!

  await addDeviceToIndex(mockKv as any, 'iphone_user_2');
  const ids2 = await getSubscriptionDeviceIds(mockKv as any);
  assert.deepEqual(ids2, ['iphone_user_1', 'iphone_user_2']);
  assert.equal(listCalls, 1); // Still 1! 0 list calls for routine operations

  await removeDeviceFromIndex(mockKv as any, 'iphone_user_1');
  const ids3 = await getSubscriptionDeviceIds(mockKv as any);
  assert.deepEqual(ids3, ['iphone_user_2']);
  assert.equal(listCalls, 1); // Still 1!
});

