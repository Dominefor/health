# Сервер Web Push для iPhone PWA («Забота о здоровье»)

Автономный сервер для доставки фоновых Web Push уведомлений на iPhone (iOS Safari PWA) и Android (Chrome).  
Идеально подходит для развёртывания на собственном VPS рядом с **n8n** или другими сервисами.

---

### Почему свой VPS лучше Cloudflare Workers:
1. **Работает в России без VPN**: собственный IP VPS не блокируется российскими провайдерами (в отличие от `*.workers.dev`).
2. **Никаких лимитов**: нет ограничений по 1000 операций в день, cron и проверки расписания работают каждую секунду/минуту бесплатно и без ограничений.
3. **Бесплатно рядом с n8n**: потребляет всего ~35 МБ оперативной памяти и 0% CPU, поэтому легко живёт на самом дешёвом VPS (за 150–250 руб/мес) вместе с n8n.

---

### Быстрый старт на VPS (через Docker)

1. Скопируйте папку `vps-push-server` на ваш VPS:
   ```bash
   scp -r vps-push-server root@YOUR_VPS_IP:/opt/zabota-push
   ```
2. Подключитесь к VPS и запустите контейнер:
   ```bash
   cd /opt/zabota-push
   docker compose up -d --build
   ```
3. Сервер запустится на порту `3001`. Проверить статус:
   ```bash
   curl http://localhost:3001/health
   ```
   Ответ: `{"ok":true,"service":"zabota-vps-push",...}`

---

### Настройка HTTPS (обязательно для iOS Web Push)

iOS Safari требует, чтобы адрес сервера работал по **HTTPS**. Если у вас на VPS уже есть Nginx, Traefik, Caddy или Nginx Proxy Manager, просто проксируйте запросы на порт `3001`:

#### Пример для Caddyfile (самый простой веб-сервер с авто-SSL):
```caddy
push.your-domain.ru {
    reverse_proxy localhost:3001
}
```

#### Пример для Nginx:
```nginx
server {
    server_name push.your-domain.ru;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

### Подключение в приложении «Забота о здоровье»
1. Откройте приложение на iPhone (добавленное на экран «Домой»).
2. Перейдите во вкладку **«Справка и настройки»** → найдите блок **«Сервер Web Push (для iPhone и Safari)»**.
3. Введите адрес вашего сервера: `https://push.your-domain.ru`
4. Нажмите **«Сохранить и проверить связь»**.
5. Нажмите **«Обновить Пуш-подписку»**, а затем **«Тестовый пуш»**.
