import express from 'express';
import cors from 'cors';
import webPush from 'web-push';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3001;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'subscriptions.json');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:s.agafonov@e1.ru';

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// 1. Инициализация постоянных VAPID-ключей
let vapidKeys;
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  vapidKeys = {
    publicKey: process.env.VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };
} else if (fs.existsSync(VAPID_FILE)) {
  try {
    vapidKeys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf-8'));
  } catch (err) {
    console.warn('Не удалось прочитать vapid.json, генерируем новые ключи:', err.message);
  }
}

if (!vapidKeys?.publicKey || !vapidKeys?.privateKey) {
  vapidKeys = webPush.generateVAPIDKeys();
  fs.writeFileSync(VAPID_FILE, JSON.stringify(vapidKeys, null, 2), 'utf-8');
  console.log('Сгенерированы и сохранены новые VAPID-ключи в', VAPID_FILE);
}

webPush.setVapidDetails(VAPID_SUBJECT, vapidKeys.publicKey, vapidKeys.privateKey);

// 2. Хранилище подписок и отправленных уведомлений в JSON-файле
let state = {
  subscriptions: {}, // deviceId -> { deviceId, subscription, alarms: [], updatedAt }
  sentDeduplication: {}, // key -> timestamp
};

if (fs.existsSync(DB_FILE)) {
  try {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    if (raw && typeof raw === 'object') {
      state.subscriptions = raw.subscriptions || {};
      state.sentDeduplication = raw.sentDeduplication || {};
    }
  } catch (err) {
    console.warn('Не удалось загрузить базу подписок, создаём чистую:', err.message);
  }
}

function saveState() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Ошибка сохранения данных в файл:', err);
  }
}

// 3. Очистка устаревших дедупликаций (старше 48 часов)
function cleanExpiredDeduplications() {
  const cutoff = Date.now() - 48 * 3600 * 1000;
  let changed = false;
  for (const [key, timestamp] of Object.entries(state.sentDeduplication)) {
    if (timestamp < cutoff) {
      delete state.sentDeduplication[key];
      changed = true;
    }
  }
  if (changed) saveState();
}

// 4. Планировщик отправки по расписанию (каждые 30 секунд)
const CRON_LOOKBACK_MS = 5 * 60 * 1000;
const CRON_LOOKAHEAD_MS = 25 * 1000;

async function checkAndSendDuePushes() {
  const now = Date.now();
  cleanExpiredDeduplications();

  let changed = false;
  for (const [deviceId, record] of Object.entries(state.subscriptions)) {
    if (!record?.subscription?.endpoint || !Array.isArray(record?.alarms)) continue;

    for (const alarm of record.alarms) {
      const ts = Number(alarm?.fireAtTimestamp);
      if (!Number.isFinite(ts)) continue;

      // Попадает в окно срабатывания?
      if (ts <= now + CRON_LOOKAHEAD_MS && ts >= now - CRON_LOOKBACK_MS) {
        const dedupKey = `${deviceId}:${alarm.key}`;
        if (state.sentDeduplication[dedupKey]) continue; // Уже отправляли

        const payload = JSON.stringify({
          title: alarm.title,
          body: alarm.body,
          tag: `med_${alarm.doseKey || alarm.key}`,
          url: './',
        });

        try {
          await webPush.sendNotification(record.subscription, payload, {
            TTL: 3600,
            urgency: 'high',
          });
          state.sentDeduplication[dedupKey] = now;
          changed = true;
          console.log(`[PUSH] Отправлено уведомление для ${deviceId}: "${alarm.title}"`);
        } catch (err) {
          console.error(`[PUSH ERROR] Ошибка отправки для ${deviceId}:`, err.statusCode || err.message);
          if (err.statusCode === 404 || err.statusCode === 410) {
            console.log(`[PUSH] Подписка ${deviceId} устарела, удаляем.`);
            delete state.subscriptions[deviceId];
            changed = true;
            break;
          }
        }
      }
    }
  }

  if (changed) saveState();
}

setInterval(checkAndSendDuePushes, 30 * 1000);

// 5. Express API
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get(['/', '/health'], (req, res) => {
  res.json({
    ok: true,
    service: 'zabota-vps-push',
    activeDevices: Object.keys(state.subscriptions).length,
    now: Date.now(),
  });
});

app.get('/vapid-public-key', (req, res) => {
  res.json({
    ok: true,
    publicKey: vapidKeys.publicKey,
  });
});

app.post('/subscribe', (req, res) => {
  const { deviceId, subscription, alarms } = req.body || {};
  if (!deviceId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return res.status(400).json({ ok: false, error: 'Invalid deviceId or PushSubscription' });
  }

  state.subscriptions[deviceId] = {
    deviceId,
    subscription,
    alarms: Array.isArray(alarms) ? alarms.slice(0, 150) : [],
    updatedAt: Date.now(),
  };
  saveState();

  console.log(`[SUBSCRIBE] Устройство ${deviceId} обновлено. Расписаний: ${state.subscriptions[deviceId].alarms.length}`);
  res.json({
    ok: true,
    scheduledCount: state.subscriptions[deviceId].alarms.length,
  });
});

app.post('/unsubscribe', (req, res) => {
  const { deviceId } = req.body || {};
  if (deviceId && state.subscriptions[deviceId]) {
    delete state.subscriptions[deviceId];
    saveState();
    console.log(`[UNSUBSCRIBE] Устройство ${deviceId} удалено.`);
  }
  res.json({ ok: true });
});

app.post('/test', async (req, res) => {
  let { deviceId, subscription } = req.body || {};

  if (!subscription?.endpoint && deviceId && state.subscriptions[deviceId]) {
    subscription = state.subscriptions[deviceId].subscription;
  }

  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return res.status(400).json({ ok: false, error: 'Подписка не найдена. Нажмите сначала «Подключить уведомления».' });
  }

  const payload = JSON.stringify({
    title: 'Проверка уведомлений: Забота о здоровье',
    body: 'Отлично! Фоновые Push-уведомления через ваш собственный VPS работают.',
    tag: `test_${Date.now()}`,
    url: './',
  });

  try {
    const result = await webPush.sendNotification(subscription, payload, {
      TTL: 3600,
      urgency: 'high',
    });
    console.log(`[TEST PUSH OK] Статус: ${result.statusCode}`);
    res.json({ ok: true, pushStatus: result.statusCode });
  } catch (err) {
    const status = err.statusCode || 500;
    const body = err.body || err.message || '';
    console.error(`[TEST PUSH FAIL] HTTP ${status}:`, body);
    res.status(502).json({
      ok: false,
      pushStatus: status,
      error: `Push-сервер ответил ${status}: ${body}`,
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Забота о здоровье (Push Server) запущен на http://0.0.0.0:${PORT}`);
  console.log(`VAPID Public Key: ${vapidKeys.publicKey}`);
});
