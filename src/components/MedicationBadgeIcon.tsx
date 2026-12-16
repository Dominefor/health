import {
  Droplets,
  Pill,
  Sparkles,
  Syringe,
  Tablets,
  TestTube,
} from 'lucide-react';
import type { MedicationColor, MedicationIcon } from '../types/health';

export const MEDICATION_COLOR_MAP: Record<
  MedicationColor,
  { label: string; bg: string; fg: string; ring: string }
> = {
  sage: {
    label: 'Шалфейный',
    bg: 'bg-[#E5EFE9] dark:bg-[#23382D]',
    fg: 'text-[#3D6652] dark:text-[#86BFA3]',
    ring: 'ring-[#4E7A65]/30',
  },
  terracotta: {
    label: 'Терракотовый',
    bg: 'bg-[#F9E7E0] dark:bg-[#3C251D]',
    fg: 'text-[#B54F30] dark:text-[#EB9679]',
    ring: 'ring-[#D97757]/30',
  },
  ochre: {
    label: 'Янтарный',
    bg: 'bg-[#FBF0DA] dark:bg-[#382C1B]',
    fg: 'text-[#9E6518] dark:text-[#E5B064]',
    ring: 'ring-[#D69A42]/30',
  },
  slate: {
    label: 'Графитовый',
    bg: 'bg-[#EAE7E2] dark:bg-[#33302B]',
    fg: 'text-[#4B4640] dark:text-[#CFC7BD]',
    ring: 'ring-[#78716A]/30',
  },
  plum: {
    label: 'Сливовый',
    bg: 'bg-[#F0E7F1] dark:bg-[#342636]',
    fg: 'text-[#734A78] dark:text-[#C89ECD]',
    ring: 'ring-[#8B5D91]/30',
  },
  teal: {
    label: 'Бирюзовый',
    bg: 'bg-[#E3EFF1] dark:bg-[#1F3438]',
    fg: 'text-[#356871] dark:text-[#7FC0CA]',
    ring: 'ring-[#46848F]/30',
  },
};

interface Props {
  icon: MedicationIcon;
  color: MedicationColor;
  size?: 'sm' | 'md' | 'lg';
}

export function MedicationBadgeIcon({ icon, color, size = 'md' }: Props) {
  const palette = MEDICATION_COLOR_MAP[color] ?? MEDICATION_COLOR_MAP.sage;
  const boxSize =
    size === 'lg' ? 'w-14 h-14 rounded-2xl' : size === 'sm' ? 'w-10 h-10 rounded-xl' : 'w-12 h-12 rounded-2xl';
  const iconSize = size === 'lg' ? 28 : size === 'sm' ? 20 : 24;

  const renderIcon = () => {
    switch (icon) {
      case 'tablet':
        return <Tablets size={iconSize} strokeWidth={2} aria-hidden="true" />;
      case 'capsule':
        return <Pill size={iconSize} strokeWidth={2} className="rotate-45" aria-hidden="true" />;
      case 'drops':
        return <Droplets size={iconSize} strokeWidth={2} aria-hidden="true" />;
      case 'syringe':
        return <Syringe size={iconSize} strokeWidth={2} aria-hidden="true" />;
      case 'sachet':
        return <TestTube size={iconSize} strokeWidth={2} aria-hidden="true" />;
      case 'pill':
      default:
        return <Pill size={iconSize} strokeWidth={2} aria-hidden="true" />;
    }
  };

  return (
    <div
      className={`${boxSize} ${palette.bg} ${palette.fg} flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      {renderIcon()}
    </div>
  );
}
