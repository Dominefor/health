# Забота о здоровье — Персональный помощник по приёму лекарств

Веб-приложение с крупным, комфортным интерфейсом для контроля приёма лекарств, ведения дневника давления/глюкозы и клинических памяток. Все данные хранятся локально на устройстве.

---

## Как опубликовать сайт на GitHub Pages (бесплатно)

В проекте уже настроен автоматический сценарий `.github/workflows/deploy.yml`.

1. **Создайте репозиторий на GitHub**:
   - Зайдите на [github.com](https://github.com) и нажмите **New repository** (например, `zabota-health`).
   - Загрузите все файлы этого проекта в ветку `main`.
2. **Включите GitHub Pages в настройках репозитория**:
   - Откройте ваш репозиторий → вкладка **Settings** → в левом меню выберите **Pages**.
   - В пункте **Source** выберите **GitHub Actions** (не «Deploy from a branch»).
3. **Запуск публикации**:
   - Перейдите во вкладку **Actions** — сборка запустится автоматически (или нажмите **Run workflow**).
   - Через 1–2 минуты во вкладке **Pages** (и в логе шага `deploy`) появится готовая ссылка вида `https://<ваш-логин>.github.io/zabota-health/`.
   - Её можно открыть в Chrome на смартфоне и нажать «Добавить на главный экран», чтобы использовать как обычное приложение.

---

## Как упаковать приложение в Android APK через Capacitor (пошагово)

Для сборки APK на компьютере понадобится установить:
- **Node.js** (версия 20 или 22 LTS): [nodejs.org](https://nodejs.org)
- **Android Studio** (со встроенным Android SDK): [developer.android.com/studio](https://developer.android.com/studio)

### Шаг 1. Подготовьте веб-сборку
Откройте терминал (или командную строку) в папке проекта и выполните:
```bash
npm install
npm run build
```

### Шаг 2. Установите Capacitor CLI и добавьте платформу Android
```bash
npm install -D @capacitor/cli
npx cap add android
```
Эта команда создаст папку `android/` с готовым проектом для Android Studio (настройки уже прописаны в `capacitor.config.ts`).

### Шаг 3. Синхронизируйте проект и добавьте разрешения в Android
```bash
npx cap sync android
```
Откройте файл `android/app/src/main/AndroidManifest.xml` и убедитесь, что внутри `<manifest ...>` есть разрешения для точных будильников:
```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.USE_EXACT_ALARM" />
```

### Шаг 4. Соберите APK в Android Studio
1. Запустите Android Studio из терминала командой:
   ```bash
   npx cap open android
   ```
2. Подождите 1–2 минуты, пока Gradle загрузит компоненты (индикатор внизу справа).
3. В верхнем меню выберите **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Когда сборка завершится, нажмите **locate** во всплывающем окне — там будет готовый файл `app-debug.apk`.
5. Перешлите `app-debug.apk` на телефон (например, через Telegram или USB-кабель) и установите, разрешив установку из этого источника.
6. **Важно на телефоне для будильников:** в настройках телефона (Настройки → Приложения → «Забота о здоровье» → Батарея) выберите «Без ограничений» и разрешите «Будильники и напоминания».

> При любых будущих изменениях кода достаточно выполнить `npm run build && npx cap sync android`, а затем заново нажать Build APK в Android Studio.
