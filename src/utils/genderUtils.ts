import type { UserGender } from '../types/health';

export interface GenderCopy {
  takenButton: string;
  repeatIfNotTakenLabel: string;
  alarmRepeatHint: (minutes: number) => string;
  skipReasonPlaceholder: string;
  addressNamePlaceholder: string;
  demoSkipReason: string;
}

export function getGenderCopy(gender: UserGender = 'female'): GenderCopy {
  if (gender === 'male') {
    return {
      takenButton: 'Выпил',
      repeatIfNotTakenLabel: 'Повторять, если не отмечено «Выпил»',
      alarmRepeatHint: (minutes: number) =>
        `Если закрыть окно без отметки «Выпил», приложение напомнит ещё раз через ${minutes} мин.`,
      skipReasonPlaceholder: 'Например: низкий пульс, забыл взять с собой',
      addressNamePlaceholder: 'Иван Петрович',
      demoSkipReason: 'Поздно вернулся домой, решил не принимать перед сном',
    };
  }

  return {
    takenButton: 'Выпила',
    repeatIfNotTakenLabel: 'Повторять, если не отмечено «Выпила»',
    alarmRepeatHint: (minutes: number) =>
      `Если закрыть окно без отметки «Выпила», приложение напомнит ещё раз через ${minutes} мин.`,
    skipReasonPlaceholder: 'Например: низкий пульс, забыла взять с собой',
    addressNamePlaceholder: 'Валентина Ивановна',
    demoSkipReason: 'Поздно вернулась домой, решила не принимать перед сном',
  };
}
