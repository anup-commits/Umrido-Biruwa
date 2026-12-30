import {
  AlertCircle,
  AlertTriangle,
  Bug,
  CameraOff,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import type { TranslationKey } from '../i18n/translations'
import type { ResultStatus } from '../types/api'

interface StatusMeta {
  labelKey: TranslationKey
  descKey: TranslationKey
  toneClass: string
  iconClass: string
  icon: typeof CheckCircle2
}

const STATUS_META: Record<ResultStatus, StatusMeta> = {
  healthy: {
    labelKey: 'statusHealthy',
    descKey: 'statusDescHealthy',
    toneClass:
      'bg-status-healthy-bg text-status-healthy-text border-status-healthy-border',
    iconClass: 'text-status-healthy-text',
    icon: CheckCircle2,
  },
  possible_disease: {
    labelKey: 'statusPossibleDisease',
    descKey: 'statusDescPossibleDisease',
    toneClass: 'bg-status-alert-bg text-status-alert-text border-status-alert-border',
    iconClass: 'text-status-alert-text',
    icon: AlertCircle,
  },
  possible_pest: {
    labelKey: 'statusPossiblePest',
    descKey: 'statusDescPossiblePest',
    toneClass: 'bg-status-warn-bg text-status-warn-text border-status-warn-border',
    iconClass: 'text-status-warn-text',
    icon: Bug,
  },
  uncertain: {
    labelKey: 'statusUncertain',
    descKey: 'statusDescUncertain',
    toneClass: 'bg-status-warn-bg text-status-warn-text border-status-warn-border',
    iconClass: 'text-status-warn-text',
    icon: HelpCircle,
  },
  expert_review: {
    labelKey: 'statusExpertReview',
    descKey: 'statusDescExpertReview',
    toneClass: 'bg-earth-soft text-[#6d451c] border-earth/50',
    iconClass: 'text-[#8c5922]',
    icon: AlertTriangle,
  },
  poor_image_quality: {
    labelKey: 'statusPoorQuality',
    descKey: 'statusDescPoorQuality',
    toneClass: 'bg-status-warn-bg text-status-warn-text border-status-warn-border',
    iconClass: 'text-status-warn-text',
    icon: CameraOff,
  },
}

export function getStatusMeta(status: ResultStatus): StatusMeta {
  return STATUS_META[status]
}

interface StatusBadgeProps {
  status: ResultStatus
  size?: 'sm' | 'md'
}

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const { t } = useLanguage()
  const meta = STATUS_META[status]
  const Icon = meta.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${meta.toneClass} ${
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm'
      }`}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} aria-hidden="true" />
      <span>{t(meta.labelKey)}</span>
    </span>
  )
}
