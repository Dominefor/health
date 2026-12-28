export type ThemeMode = 'light' | 'dark';

export type FontSizeMode = 'normal' | 'large' | 'xlarge';

export type AppTab = 'today' | 'calendar' | 'meds' | 'diary' | 'guides';

export type MealTiming =
  | 'fasting'      // Натощак
  | 'before_meal'  // До еды
  | 'with_meal'    // Во время еды
  | 'after_meal'   // После еды
  | 'any';         // Неважно

export type MedicationForm =
  | 'tablet'
  | 'capsule'
  | 'drops'
  | 'injection'
  | 'powder'
  | 'solution';

export type DosageUnit = 'мг' | 'мкг' | 'мл' | 'шт.' | 'капли' | 'МЕ';

export type ScheduleMode =
  | 'daily'     // Ежедневно (1-4 раза)
  | 'weekdays'  // По дням недели
  | 'interval'  // Каждые N дней
  | 'course'    // Курсом (дата старта + длительность)
  | 'prn';      // По требованию

export type MedicationColor =
  | 'sage'
  | 'terracotta'
  | 'ochre'
  | 'slate'
  | 'plum'
  | 'teal';

export type MedicationIcon =
  | 'pill'
  | 'tablet'
  | 'capsule'
  | 'drops'
  | 'syringe'
  | 'sachet';

export interface MedicationSchedule {
  mode: ScheduleMode;
  times: string[]; // "HH:MM" sorted ascending, up to 4
  weekdays?: number[]; // 1=Mon .. 7=Sun (ISO weekday)
  intervalDays?: number; // e.g., 2 = every other day
  startDate?: string; // "YYYY-MM-DD"
  courseDays?: number; // e.g., 14
}

export interface Medication {
  id: string;
  name: string;
  form: MedicationForm;
  dosageAmount: string;
  dosageUnit: DosageUnit;
  mealTiming: MealTiming;
  notes: string;
  color: MedicationColor;
  icon: MedicationIcon;
  schedule: MedicationSchedule;
  stockCount: number;
  dosePerIntake: number;
  packSize: number;
  lowStockThresholdDays: number;
  lowStockThresholdUnits: number;
  isDemo?: boolean;
  archived?: boolean;
  createdAt: string;
}

export type DoseLogStatus = 'taken' | 'skipped' | 'snoozed';

export interface DoseLog {
  id: string;
  medicationId: string;
  date: string; // "YYYY-MM-DD"
  scheduledTime: string; // "HH:MM" or "PRN" for on-demand
  status: DoseLogStatus;
  takenAt?: string; // ISO string or "HH:MM"
  actualTimeDisplay?: string; // "HH:MM"
  snoozedUntil?: string; // "HH:MM"
  skipReason?: string;
  doseConsumed?: number; // tracked for accurate stock restoration on undo
  createdAt: string;
}

export interface VitalsEntry {
  id: string;
  recordedAt: string; // ISO string
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  glucose?: number;
  temperature?: number;
  wellbeing?: 1 | 2 | 3 | 4 | 5;
  note?: string;
  isDemo?: boolean;
}

export interface PersonalNote {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  updatedAt: string;
  isDemo?: boolean;
}

export type UserGender = 'female' | 'male';

export interface UserProfile {
  addressName: string; // e.g., "Валентина Ивановна" or "Иван Петрович"
  gender: UserGender;
  stockTrackingEnabled: boolean;
  theme: ThemeMode;
  fontSize: FontSizeMode;
  soundEnabled: boolean;
  browserNotificationsEnabled: boolean;
  repeatRemindersEnabled: boolean;
  repeatIntervalMinutes: 5 | 10 | 15;
  repeatMaxCount: 2 | 3 | 5;
  onboardingCompleted: boolean;
}

export interface AppData {
  schemaVersion: number;
  profile: UserProfile;
  medications: Medication[];
  doseLogs: DoseLog[];
  vitals: VitalsEntry[];
  personalNotes: PersonalNote[];
}

export type DayPeriod = 'morning' | 'day' | 'evening' | 'bedtime' | 'prn';

export interface ScheduledDoseItem {
  key: string; // `${medication.id}_${date}_${scheduledTime}`
  medication: Medication;
  date: string;
  scheduledTime: string; // "HH:MM"
  period: DayPeriod;
  log?: DoseLog;
}

export type DayStatusColor = 'none' | 'all_taken' | 'partial' | 'missed' | 'planned';

export interface DayAdherenceSummary {
  date: string;
  totalScheduled: number;
  takenCount: number;
  skippedCount: number;
  status: DayStatusColor;
}

export interface ClinicalGuide {
  id: string;
  topic: 'interactions' | 'monitoring' | 'missed_dose' | 'storage';
  topicLabel: string;
  title: string;
  summary: string;
  keyPoints: string[];
  clinicalNote: string;
}
