import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Download,
  Edit3,
  ExternalLink,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { CLINICAL_GUIDES } from '../data/clinicalGuides';
import {
  isNativePlatform,
  notificationService,
  type NotificationPermissionReport,
} from '../services/notificationService';
import { validateAndParseBackup } from '../services/storageService';
import { WebPushCard } from './WebPushCard';
import {
  APP_VERSION,
  applyWebOtaUpdate,
  checkLatestGitHubUpdate,
  checkWebPwaUpdate,
  GITHUB_REPO,
  isAndroidClient,
  LATEST_APK_URL,
  type UpdateCheckOutcome,
  type WebPwaUpdateStatus,
} from '../services/updateService';
import type {
  AppData,
  ClinicalGuide,
  FontSizeMode,
  PersonalNote,
  ThemeMode,
  UserGender,
  UserProfile,
} from '../types/health';
import { toISODate } from '../utils/dateUtils';
import { getGenderCopy } from '../utils/genderUtils';

interface GuidesAndSettingsViewProps {
  data: AppData;
  permReport?: NotificationPermissionReport | null;
  onRequestNotificationPermission?: () => Promise<void> | void;
  onRequestExactAlarm?: () => Promise<void> | void;
  onRequestBatteryExemption?: () => Promise<void> | void;
  onOpenNotificationSettings?: () => Promise<void> | void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onSaveNote: (note: PersonalNote) => void;
  onDeleteNote: (id: string) => void;
  onRestoreBackup: (restored: AppData) => void;
  onRestartOnboarding: () => void;
  onClearDemoItems: () => void;
  onResetAllData: () => void;
}

type SubTab = 'clinical' | 'notes' | 'settings';
type GuideTopicFilter = 'all' | ClinicalGuide['topic'];

export function GuidesAndSettingsView({
  data,
  permReport: externalPermReport,
  onRequestNotificationPermission,
  onRequestExactAlarm,
  onRequestBatteryExemption,
  onOpenNotificationSettings,
  onUpdateProfile,
  onSaveNote,
  onDeleteNote,
  onRestoreBackup,
  onRestartOnboarding,
  onClearDemoItems,
  onResetAllData,
}: GuidesAndSettingsViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('settings');
  const [topicFilter, setTopicFilter] = useState<GuideTopicFilter>('all');
  const [guideSearch, setGuideSearch] = useState('');

  // Personal notes state
  const [editingNote, setEditingNote] = useState<PersonalNote | null>(null);
  const [noteFormOpen, setNoteFormOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState('Протоколы');
  const [noteContent, setNoteContent] = useState('');
  const [noteError, setNoteError] = useState('');

  // Settings & Notification Test state
  const [localPermReport, setLocalPermReport] = useState<NotificationPermissionReport | null>(null);
  const permReport = externalPermReport ?? localPermReport;
  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [instantSentNotice, setInstantSentNotice] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [pendingRestore, setPendingRestore] = useState<AppData | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingOta, setApplyingOta] = useState(false);
  const [otaError, setOtaError] = useState('');
  const [updateOutcome, setUpdateOutcome] = useState<UpdateCheckOutcome | null>(null);
  const [webPwaOutcome, setWebPwaOutcome] = useState<WebPwaUpdateStatus | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    notificationService.checkPermissionsAndHealth().then(setLocalPermReport);
  }, []);

  useEffect(() => {
    if (testCountdown === null) return;
    if (testCountdown <= 0) {
      setTestCountdown(null);
      return;
    }
    const id = window.setTimeout(() => setTestCountdown(testCountdown - 1), 1000);
    return () => window.clearTimeout(id);
  }, [testCountdown]);

  const copy = getGenderCopy(data.profile.gender);
  const hasDemoItems =
    data.medications.some((m) => m.isDemo) ||
    data.vitals.some((v) => v.isDemo) ||
    data.personalNotes.some((n) => n.isDemo);

  const filteredGuides = CLINICAL_GUIDES.filter((g) => {
    if (topicFilter !== 'all' && g.topic !== topicFilter) return false;
    const q = guideSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      g.title.toLowerCase().includes(q) ||
      g.summary.toLowerCase().includes(q) ||
      g.keyPoints.some((kp) => kp.toLowerCase().includes(q))
    );
  });

  const sortedNotes = [...data.personalNotes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const openNewNote = () => {
    setEditingNote(null);
    setNoteTitle('');
    setNoteCategory('Протоколы');
    setNoteContent('');
    setNoteError('');
    setNoteFormOpen(true);
  };

  const openEditNote = (note: PersonalNote) => {
    setEditingNote(note);
    setNoteTitle(note.title);
    setNoteCategory(note.category);
    setNoteContent(note.content);
    setNoteError('');
    setNoteFormOpen(true);
  };

  const handleSaveNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) {
      setNoteError('Укажите заголовок и текст памятки.');
      return;
    }
    const saved: PersonalNote = {
      id: editingNote?.id ?? `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: noteTitle.trim(),
      category: noteCategory.trim() || 'Заметки',
      content: noteContent.trim(),
      pinned: editingNote?.pinned ?? false,
      updatedAt: new Date().toISOString(),
      isDemo: false,
    };
    onSaveNote(saved);
    setNoteFormOpen(false);
  };

  const handleDownloadBackup = () => {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `zabota-health-backup-${toISODate(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateAndParseBackup(text);
      if (!parsed.ok) {
        setBackupError((parsed as { ok: false; error: string }).error);
        return;
      }
      setBackupError('');
      setPendingRestore(parsed.data);
    } catch {
      setBackupError('Ошибка при чтении файла.');
    }
  };

  const handleTriggerInstantTest = async () => {
    setInstantSentNotice(true);
    await notificationService.sendInstantTestNotification(
      data.profile.soundEnabled,
      data.profile.browserNotificationsEnabled
    );
    window.setTimeout(() => setInstantSentNotice(false), 3500);
  };

  const handleTriggerTestAlarm = async () => {
    setTestCountdown(5);
    await notificationService.scheduleTestNotification(
      data.profile.soundEnabled,
      data.profile.browserNotificationsEnabled
    );
  };

  const handleRequestPerms = async () => {
    if (onRequestNotificationPermission) {
      await onRequestNotificationPermission();
    } else {
      const report = await notificationService.requestPermissions();
      setLocalPermReport(report);
      if (report.displayPermission === 'granted') {
        onUpdateProfile({ browserNotificationsEnabled: true });
      }
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setOtaError('');
    if (!isNativePlatform()) {
      const webRes = await checkWebPwaUpdate();
      setWebPwaOutcome(webRes);
      setCheckingUpdate(false);
      return;
    }
    const outcome = await checkLatestGitHubUpdate(GITHUB_REPO, APP_VERSION);
    setUpdateOutcome(outcome);
    setCheckingUpdate(false);
  };

  const handleApplyWebOta = async (zipUrl: string, version: string) => {
    setApplyingOta(true);
    setOtaError('');
    const res = await applyWebOtaUpdate(zipUrl, version);
    if (!res.ok) {
      setOtaError((res as { ok: false; errorMessage: string }).errorMessage);
    }
    setApplyingOta(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
          Настройки и памятки
        </h1>
        <p className="mt-1 text-base text-[var(--text-secondary)]">
          Профиль, уведомления, резервная копия, клинический справочник и заметки
        </p>
      </div>

      {/* Sub-navigation */}
      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Разделы настроек и памяток"
      >
        {(
          [
            { id: 'settings', label: 'Настройки и профиль', icon: Settings },
            { id: 'clinical', label: 'Клинические памятки', icon: BookOpen },
            { id: 'notes', label: 'Мои заметки и протоколы', icon: Edit3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[48px] px-4 py-2.5 rounded-2xl font-semibold text-sm inline-flex items-center gap-2 transition-colors ${
                active
                  ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                  : 'bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Clinical Guides */}
      {subTab === 'clinical' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                size={20}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={guideSearch}
                onChange={(e) => setGuideSearch(e.target.value)}
                placeholder="Поиск по памяткам (например: CYP3A4, тироксин, АД)..."
                aria-label="Поиск по клиническим памяткам"
                className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'Все темы' },
                { id: 'interactions', label: 'Взаимодействия' },
                { id: 'monitoring', label: 'Мониторинг АД и глюкозы' },
                { id: 'missed_dose', label: 'Пропуск дозы' },
                { id: 'storage', label: 'Хранение и безопасность' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTopicFilter(f.id)}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border transition-colors ${
                  topicFilter === f.id
                    ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredGuides.map((guide) => (
              <article
                key={guide.id}
                className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-3"
              >
                <p className="text-xs font-bold text-[var(--accent-sage)]">{guide.topicLabel}</p>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] leading-snug">
                  {guide.title}
                </h2>
                <p className="text-sm font-medium text-[var(--text-secondary)] leading-relaxed">
                  {guide.summary}
                </p>
                <ul className="space-y-2 pt-1 text-sm text-[var(--text-primary)] leading-relaxed">
                  {guide.keyPoints.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[var(--accent-sage)] font-bold mt-0.5">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-2xl p-3.5 border border-[var(--border-hairline)]">
                  {guide.clinicalNote}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Personal Notes & Protocols */}
      {subTab === 'notes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-[var(--text-secondary)]">
              Свои схемы титрации, важные наблюдения и контакты врачей
            </p>
            <button
              type="button"
              onClick={openNewNote}
              className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-base inline-flex items-center gap-2"
            >
              <Plus size={20} />
              <span>Создать заметку</span>
            </button>
          </div>

          {noteFormOpen && (
            <form
              onSubmit={handleSaveNoteSubmit}
              className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4"
            >
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {editingNote ? 'Редактировать заметку' : 'Новая заметка'}
              </h2>
              {noteError && (
                <p className="text-sm font-semibold text-[var(--accent-terracotta)]">
                  {noteError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="note-title"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1"
                  >
                    Заголовок
                  </label>
                  <input
                    id="note-title"
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Например: Схема титрации или Телефон врача"
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
                <div>
                  <label
                    htmlFor="note-cat"
                    className="block text-sm font-semibold text-[var(--text-primary)] mb-1"
                  >
                    Раздел
                  </label>
                  <input
                    id="note-cat"
                    type="text"
                    value={noteCategory}
                    onChange={(e) => setNoteCategory(e.target.value)}
                    className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="note-body"
                  className="block text-sm font-semibold text-[var(--text-primary)] mb-1"
                >
                  Содержание
                </label>
                <textarea
                  id="note-body"
                  rows={4}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  className="w-full p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="submit"
                  className="min-h-[48px] px-6 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-base"
                >
                  Сохранить
                </button>
                <button
                  type="button"
                  onClick={() => setNoteFormOpen(false)}
                  className="min-h-[48px] px-5 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
                >
                  Отмена
                </button>
              </div>
            </form>
          )}

          {sortedNotes.length === 0 ? (
            <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-8 text-center">
              <p className="text-base text-[var(--text-secondary)]">
                У вас пока нет личных заметок. Нажмите «Создать заметку», чтобы добавить памятку.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {sortedNotes.map((note) => (
                <article
                  key={note.id}
                  className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 sm:p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[var(--accent-sage)]">
                      {note.category}
                      {note.pinned ? ' · Закреплено' : ''}
                      {note.isDemo ? ' · Пример' : ''}
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                      {note.title}
                    </h3>
                    <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                      {note.content}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onSaveNote({ ...note, pinned: !note.pinned })}
                      className="min-h-[48px] px-4 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-1.5"
                    >
                      {note.pinned ? <PinOff size={17} /> : <Pin size={17} />}
                      <span>{note.pinned ? 'Открепить' : 'Закрепить'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditNote(note)}
                      className="min-h-[48px] px-4 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-1.5"
                    >
                      <Edit3 size={17} />
                      <span>Изменить</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      className="min-h-[48px] min-w-[48px] px-3 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] inline-flex items-center justify-center"
                      aria-label={`Удалить заметку ${note.title}`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Settings, Notifications & Backup */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Profile & Display */}
          <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-5">
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Профиль и оформление
            </h2>

            <div>
              <label
                htmlFor="profile-address-name"
                className="block text-sm font-semibold text-[var(--text-primary)] mb-1.5"
              >
                Как приложение обращается к вам
              </label>
              <input
                id="profile-address-name"
                type="text"
                value={data.profile.addressName}
                onChange={(e) => onUpdateProfile({ addressName: e.target.value })}
                placeholder={copy.addressNamePlaceholder}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-base"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Обращение (пол)
              </p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Выбор пола">
                {(
                  [
                    { id: 'female', label: 'Женский («Выпила»)' },
                    { id: 'male', label: 'Мужской («Выпил»)' },
                  ] as Array<{ id: UserGender; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={data.profile.gender === opt.id}
                    onClick={() => onUpdateProfile({ gender: opt.id })}
                    className={`min-h-[48px] px-3 py-2 rounded-2xl border text-sm font-semibold text-center leading-snug transition-colors ${
                      data.profile.gender === opt.id
                        ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Влияет на текст кнопок («Выпила» / «Выпил») и подсказки в уведомлениях.
              </p>
            </div>

            <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <p className="text-base font-semibold text-[var(--text-primary)]">
                  Учёт количества таблеток
                </p>
                <p className="text-sm text-[var(--text-secondary)]">
                  Показывать остатки в аптечке, кнопки пополнения и напоминания о покупке
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(data.profile.stockTrackingEnabled)}
                aria-label="Учёт количества таблеток и напоминания о покупке"
                onClick={() =>
                  onUpdateProfile({
                    stockTrackingEnabled: !data.profile.stockTrackingEnabled,
                  })
                }
                className={`w-full sm:w-auto min-h-[48px] min-w-[96px] px-4 rounded-2xl font-semibold text-sm shrink-0 transition-colors ${
                  data.profile.stockTrackingEnabled
                    ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {data.profile.stockTrackingEnabled ? 'Включён' : 'Выкл.'}
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Размер шрифта</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'normal', label: 'Обычный' },
                    { id: 'large', label: 'Крупный' },
                    { id: 'xlarge', label: 'Очень крупный' },
                  ] as Array<{ id: FontSizeMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateProfile({ fontSize: opt.id })}
                    className={`min-h-[48px] px-3 py-2 rounded-2xl border text-sm font-semibold text-center leading-snug transition-colors ${
                      data.profile.fontSize === opt.id
                        ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Тема экрана</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    { id: 'light', label: 'Светлая (кремовая)' },
                    { id: 'dark', label: 'Ночная (тёплая тёмная)' },
                  ] as Array<{ id: ThemeMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateProfile({ theme: opt.id })}
                    className={`min-h-[48px] px-3 py-2 rounded-2xl border text-sm font-semibold text-center leading-snug transition-colors ${
                      data.profile.theme === opt.id
                        ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-3">
              <button
                type="button"
                onClick={onRestartOnboarding}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center justify-center gap-2"
              >
                <RotateCcw size={18} />
                <span>Пройти обучение заново</span>
              </button>

              {hasDemoItems && (
                <button
                  type="button"
                  onClick={onClearDemoItems}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-[var(--border-hairline)] hover:bg-[var(--accent-amber-soft)] text-[var(--text-primary)] font-semibold text-sm"
                >
                  Очистить примеры и оставить свои записи
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-[var(--accent-terracotta)]/40 hover:bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] font-semibold text-sm"
              >
                Начать с чистого листа (очистить все данные)
              </button>
            </div>
          </section>

          {/* Notifications & Backup */}
          <div className="space-y-6">
            <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <Bell size={22} className="text-[var(--accent-terracotta)]" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  Звук и уведомления
                </h2>
              </div>

              <div className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0">
                  <p className="text-base font-semibold text-[var(--text-primary)]">
                    Звуковой сигнал будильника
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Приятная мелодия при наступлении времени приёма
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={data.profile.soundEnabled}
                  onClick={() => onUpdateProfile({ soundEnabled: !data.profile.soundEnabled })}
                  className={`min-h-[48px] min-w-[96px] px-4 rounded-2xl font-semibold text-sm shrink-0 transition-colors ${
                    data.profile.soundEnabled
                      ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {data.profile.soundEnabled ? 'Включён' : 'Выкл.'}
                </button>
              </div>

              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {copy.repeatIfNotTakenLabel}
                    </p>
                    <p className="text-sm text-[var(--text-secondary)]">
                      Уведомление остаётся закреплённым и повторяется, пока вы не подтвердите приём
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={data.profile.repeatRemindersEnabled}
                    onClick={() =>
                      onUpdateProfile({
                        repeatRemindersEnabled: !data.profile.repeatRemindersEnabled,
                      })
                    }
                    className={`min-h-[48px] min-w-[96px] px-4 rounded-2xl font-semibold text-sm shrink-0 transition-colors ${
                      data.profile.repeatRemindersEnabled
                        ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {data.profile.repeatRemindersEnabled ? 'Включён' : 'Выкл.'}
                  </button>
                </div>

                {data.profile.repeatRemindersEnabled && (
                  <div className="space-y-3 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4">
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)] mb-2">
                        Интервал повторного напоминания
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {([5, 10, 15] as const).map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => onUpdateProfile({ repeatIntervalMinutes: mins })}
                            className={`min-h-[48px] px-2 py-2 rounded-xl border text-sm font-semibold text-center leading-tight transition-colors ${
                              data.profile.repeatIntervalMinutes === mins
                                ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                                : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                            }`}
                          >
                            {mins} мин
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)] mb-2">
                        Сколько раз повторять сигнал
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {([2, 3, 5] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => onUpdateProfile({ repeatMaxCount: cnt })}
                            className={`min-h-[48px] px-2 py-2 rounded-xl border text-sm font-semibold text-center leading-tight transition-colors ${
                              data.profile.repeatMaxCount === cnt
                                ? 'bg-[var(--accent-sage)] text-[#FAF7F2] border-[var(--accent-sage)]'
                                : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                            }`}
                          >
                            {cnt === 5 ? '5 раз' : `${cnt} раза`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <Smartphone size={18} aria-hidden="true" />
                  <span>
                    Режим работы:{' '}
                    {permReport?.isNative ? 'Приложение Android (системный будильник)' : 'Веб-браузер'}
                  </span>
                </div>

                {permReport?.isNative && (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3">
                    <div>
                      <dt className="text-[var(--text-muted)]">Показ уведомлений</dt>
                      <dd
                        className={`font-bold ${
                          permReport.displayPermission === 'granted'
                            ? 'text-[var(--accent-sage)]'
                            : 'text-[var(--accent-terracotta)]'
                        }`}
                      >
                        {permReport.displayPermission === 'granted' ? 'Разрешены' : 'Отключены'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Точные будильники</dt>
                      <dd
                        className={`font-bold ${
                          permReport.exactAlarmSetting === 'granted'
                            ? 'text-[var(--accent-sage)]'
                            : 'text-[var(--accent-terracotta)]'
                        }`}
                      >
                        {permReport.exactAlarmSetting === 'granted' ? 'Включены' : 'Требуют включения'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Работа в фоне (батарея)</dt>
                      <dd
                        className={`font-bold ${
                          permReport.ignoringBatteryOptimizations
                            ? 'text-[var(--accent-sage)]'
                            : 'text-[var(--accent-terracotta)]'
                        }`}
                      >
                        {permReport.ignoringBatteryOptimizations
                          ? 'Без ограничений'
                          : 'Может усыпляться'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Запланировано в Android</dt>
                      <dd className="font-bold text-[var(--text-primary)]">
                        {permReport.scheduledCount ?? 0} шт.
                        {permReport.nextFireAt
                          ? ` · след. в ${new Date(permReport.nextFireAt).toLocaleTimeString(
                              'ru-RU',
                              { hour: '2-digit', minute: '2-digit' }
                            )}`
                          : ''}
                      </dd>
                    </div>
                  </dl>
                )}

                <p className="text-sm text-[var(--text-secondary)]">
                  {permReport?.guidanceRu ||
                    'В браузере работает встроенный планировщик и звуковой будильник при открытой вкладке.'}
                </p>

                <div className="flex flex-wrap gap-2">
                  {permReport?.displayPermission !== 'granted' &&
                    permReport?.displayPermission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={handleRequestPerms}
                        className="min-h-[48px] px-4 py-2 rounded-xl bg-[var(--accent-terracotta)] text-[#FAF7F2] text-sm font-semibold"
                      >
                        Разрешить уведомления
                      </button>
                    )}

                  {permReport?.isNative && permReport.exactAlarmSetting === 'denied' && (
                    <button
                      type="button"
                      onClick={() => onRequestExactAlarm?.()}
                      className="min-h-[48px] px-4 py-2 rounded-xl bg-[var(--accent-terracotta)] text-[#FAF7F2] text-sm font-semibold"
                    >
                      Включить точные будильники
                    </button>
                  )}

                  {permReport?.isNative && permReport.ignoringBatteryOptimizations === false && (
                    <button
                      type="button"
                      onClick={() => onRequestBatteryExemption?.()}
                      className="min-h-[48px] px-4 py-2 rounded-xl bg-[var(--accent-sage)] text-[#FAF7F2] text-sm font-semibold"
                    >
                      Разрешить без ограничений батареи
                    </button>
                  )}

                  {permReport?.isNative && onOpenNotificationSettings && (
                    <button
                      type="button"
                      onClick={() => onOpenNotificationSettings()}
                      className="min-h-[48px] px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-sm font-semibold text-[var(--text-primary)]"
                    >
                      Настройки уведомлений Android
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleTriggerInstantTest}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Bell size={18} aria-hidden="true" />
                  <span>
                    {instantSentNotice ? 'Отправлено! Проверьте экран' : 'Отправить сейчас'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerTestAlarm}
                  disabled={testCountdown !== null}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-[var(--accent-terracotta)] hover:opacity-95 disabled:opacity-70 text-[#FAF7F2] font-semibold text-sm inline-flex items-center justify-center gap-2"
                >
                  <Volume2 size={18} aria-hidden="true" />
                  <span>
                    {testCountdown !== null
                      ? `Сработает через ${testCountdown} сек...`
                      : 'Будильник через 5 сек'}
                  </span>
                </button>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Совет: нажмите «Будильник через 5 сек» и сразу сверните приложение или выключите
                экран — через 5 секунд телефон подаст уведомление со звуком.
              </p>

              <WebPushCard
                medications={data.medications}
                doseLogs={data.doseLogs}
                scheduleOptions={{
                  repeatRemindersEnabled: data.profile.repeatRemindersEnabled,
                  repeatIntervalMinutes: data.profile.repeatIntervalMinutes,
                  repeatMaxCount: data.profile.repeatMaxCount,
                }}
              />
            </section>

            <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={22} className="text-[var(--accent-sage)]" aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  Резервная копия данных
                </h2>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Все лекарства, история приёмов, дневник давления и заметки хранятся локально на
                вашем устройстве. Периодически сохраняйте копию в файл.
              </p>

              {backupError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)] text-sm font-semibold"
                >
                  {backupError}
                </div>
              )}

              {restoreSuccess && (
                <div
                  role="status"
                  className="p-3.5 rounded-2xl bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] text-sm font-semibold"
                >
                  Данные успешно восстановлены из резервной копии!
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="min-h-[48px] flex-1 px-4 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] font-semibold text-sm inline-flex items-center justify-center gap-2"
                >
                  <Download size={18} aria-hidden="true" />
                  <span>Скачать резервную копию (JSON)</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[48px] flex-1 px-4 py-3 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center justify-center gap-2"
                >
                  <Upload size={18} aria-hidden="true" />
                  <span>Восстановить из файла</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Выбрать файл резервной копии JSON"
                />
              </div>
            </section>

            {/* App Updates: Android APK (GitHub) vs Web / iPhone PWA */}
            <section className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <RefreshCw size={22} className="text-[var(--accent-sage)]" aria-hidden="true" />
                  <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    {isNativePlatform() ? 'Обновление приложения' : 'Обновление веб-версии'}
                  </h2>
                </div>
                <span className="text-sm font-semibold px-3 py-1 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  Версия {APP_VERSION}
                </span>
              </div>

              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {isNativePlatform()
                  ? `Приложение работает полностью локально и само в интернет не выходит. Проверка и загрузка обновлений с GitHub (${GITHUB_REPO}) запускаются только по нажатию кнопки.`
                  : 'Веб-приложение и версия на экране iPhone обновляются напрямую без скачивания APK. Нажмите кнопку ниже, чтобы проверить свежую версию.'}
              </p>

              <button
                type="button"
                onClick={handleCheckUpdate}
                disabled={checkingUpdate || applyingOta}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] disabled:opacity-70 text-[var(--text-primary)] font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw
                  size={18}
                  className={checkingUpdate ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
                <span>
                  {checkingUpdate
                    ? isNativePlatform()
                      ? 'Проверяем на GitHub...'
                      : 'Проверяем обновление...'
                    : 'Проверить обновление'}
                </span>
              </button>

              {isAndroidClient() &&
                !(
                  updateOutcome?.ok &&
                  updateOutcome.result.status === 'update_available' &&
                  updateOutcome.result.apkUrl
                ) && (
                  <div className="space-y-1.5">
                    <a
                      href={LATEST_APK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      download="zabota.apk"
                      className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Download size={18} aria-hidden="true" />
                      <span>Скачать последний zabota.apk</span>
                    </a>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Прямая ссылка на свежий установочный файл с GitHub — подходит для установки
                      поверх старой версии (данные сохраняются).
                    </p>
                  </div>
                )}

              {!isNativePlatform() && webPwaOutcome && (
                <div
                  role="status"
                  className={`rounded-2xl p-4 text-sm font-semibold ${
                    webPwaOutcome.status === 'error'
                      ? 'bg-[var(--accent-terracotta-soft)] text-[var(--accent-terracotta)]'
                      : 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)]'
                  }`}
                >
                  {webPwaOutcome.message}
                </div>
              )}

              {updateOutcome && updateOutcome.ok === false && (
                <div
                  role="status"
                  className="rounded-2xl bg-[var(--accent-amber-soft)] border border-[var(--accent-terracotta)]/30 p-4 space-y-3"
                >
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {updateOutcome.errorMessage}
                  </p>
                  <a
                    href={updateOutcome.releasesPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2"
                  >
                    <ExternalLink size={17} aria-hidden="true" />
                    <span>Открыть релизы на GitHub</span>
                  </a>
                </div>
              )}

              {updateOutcome &&
                updateOutcome.ok === true &&
                updateOutcome.result.status === 'up_to_date' && (
                  <div
                    role="status"
                    className="rounded-2xl bg-[var(--accent-sage-soft)] p-4 text-sm font-semibold text-[var(--accent-sage)]"
                  >
                    У вас установлена актуальная версия ({updateOutcome.result.currentVersion}).
                  </div>
                )}

              {updateOutcome &&
                updateOutcome.ok === true &&
                updateOutcome.result.status === 'no_apk_asset' && (
                  <div
                    role="status"
                    className="rounded-2xl bg-[var(--accent-amber-soft)] border border-[var(--accent-terracotta)]/30 p-4 space-y-3"
                  >
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Вышла версия {updateOutcome.result.latestVersion}, но файлы обновления ещё
                      загружаются в релиз. Откройте страницу релизов чуть позже:
                    </p>
                    <a
                      href={updateOutcome.result.releaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2"
                    >
                      <ExternalLink size={17} aria-hidden="true" />
                      <span>Открыть релиз {updateOutcome.result.latestVersion}</span>
                    </a>
                  </div>
                )}

              {updateOutcome &&
                updateOutcome.ok === true &&
                updateOutcome.result.status === 'update_available' &&
                (updateOutcome.result.otaUrl || updateOutcome.result.apkUrl) && (
                  <div
                    role="status"
                    className="rounded-2xl bg-[var(--accent-terracotta-soft)] border border-[var(--accent-terracotta)]/40 p-4 space-y-3"
                  >
                    <div className="space-y-1">
                      <p className="text-base font-bold text-[var(--text-primary)]">
                        Доступна новая версия: {updateOutcome.result.latestVersion}
                      </p>
                      {updateOutcome.result.notes && (
                        <p className="text-sm text-[var(--text-secondary)] whitespace-pre-line">
                          {updateOutcome.result.notes}
                        </p>
                      )}
                    </div>

                    {otaError && (
                      <p className="text-sm font-semibold text-[var(--accent-terracotta)]">
                        {otaError}
                      </p>
                    )}

                    {isNativePlatform() &&
                      updateOutcome.result.otaUrl &&
                      !updateOutcome.result.requiresApkUpgrade && (
                        <button
                          type="button"
                          disabled={applyingOta}
                          onClick={() =>
                            handleApplyWebOta(
                              updateOutcome.result.otaUrl!,
                              updateOutcome.result.latestVersion
                            )
                          }
                          className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] disabled:opacity-70 text-[#FAF7F2] font-semibold text-base inline-flex items-center justify-center gap-2"
                        >
                          <RefreshCw
                            size={19}
                            className={applyingOta ? 'animate-spin' : ''}
                            aria-hidden="true"
                          />
                          <span>
                            {applyingOta
                              ? 'Обновляем интерфейс...'
                              : `Обновить без переустановки (${updateOutcome.result.otaSizeMb} МБ)`}
                          </span>
                        </button>
                      )}

                    {updateOutcome.result.apkUrl && (
                      <>
                        <a
                          href={updateOutcome.result.apkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={updateOutcome.result.apkName}
                          className={`w-full min-h-[48px] px-5 py-3 rounded-2xl font-semibold text-sm inline-flex items-center justify-center gap-2 ${
                            isNativePlatform() &&
                            updateOutcome.result.otaUrl &&
                            !updateOutcome.result.requiresApkUpgrade
                              ? 'bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                              : 'bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-hover)] text-[#FAF7F2] text-base'
                          }`}
                        >
                          <Download size={19} aria-hidden="true" />
                          <span>
                            {isNativePlatform() &&
                            updateOutcome.result.otaUrl &&
                            !updateOutcome.result.requiresApkUpgrade
                              ? `Или скачать ${updateOutcome.result.apkName || 'zabota.apk'} (${updateOutcome.result.apkSizeMb} МБ)`
                              : `Скачать обновление ${updateOutcome.result.apkName || 'zabota.apk'}${
                                  updateOutcome.result.apkSizeMb
                                    ? ` (${updateOutcome.result.apkSizeMb} МБ)`
                                    : ''
                                }`}
                          </span>
                        </a>

                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          При установке APK, если появится окно «Google Play Защита», нажмите
                          «Подробнее» → «Всё равно установить». Перед обновлением APK рекомендуем
                          сохранить резервную копию (JSON) выше.
                        </p>
                      </>
                    )}
                  </div>
                )}
            </section>
          </div>
        </div>
      )}

      {/* Confirm Backup Restore Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
            <h2
              id="restore-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              Восстановить данные из копии?
            </h2>
            <p className="text-base text-[var(--text-secondary)]">
              В выбранном файле найдено: лекарств — {pendingRestore.medications.length}, записей
              дневника — {pendingRestore.vitals.length}, заметок —{' '}
              {pendingRestore.personalNotes.length}. Текущие данные будут заменены.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onRestoreBackup(pendingRestore);
                  setPendingRestore(null);
                  setRestoreSuccess(true);
                  setTimeout(() => setRestoreSuccess(false), 3500);
                }}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-sage)] text-[#FAF7F2] font-semibold text-base"
              >
                Восстановить
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Full Reset Modal */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-all-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 space-y-4">
            <h2
              id="reset-all-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              Очистить все данные?
            </h2>
            <p className="text-base text-[var(--text-secondary)]">
              Будут удалены все лекарства, история приёмов, дневник давления и личные заметки.
              Настройки профиля (имя, тема, шрифт) сохранятся.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmResetOpen(false);
                }}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--accent-terracotta)] text-[#FAF7F2] font-semibold text-base"
              >
                Да, очистить
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[48px] flex-1 px-5 py-3 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold text-base"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
