import { AlertTriangle, CheckCircle2, Clock, MinusCircle } from 'lucide-react';
import type { Language, PaymentStatus, RecordStatus } from '../types/domain';
import { getT } from '../i18n/translations';

interface StatusLabelProps {
  status: PaymentStatus | RecordStatus;
  lang: Language;
}

export function StatusLabel({ status, lang }: StatusLabelProps) {
  const t = getT(lang);
  const label = t.status[status] || status;

  if (status === 'FULLY_PAID' || status === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] bg-[#DCFCE7]/70 border border-[#86EFAC] px-2 py-0.5 rounded whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'PARTIALLY_PAID') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'EXCEEDS_DEPOSIT') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 rounded whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded whitespace-nowrap">
        <MinusCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
