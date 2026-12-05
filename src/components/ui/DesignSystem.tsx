import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

interface RolePageHeaderProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export const RolePageHeader: React.FC<RolePageHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  actions,
}) => {
  return (
    <section className="pf-card p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
      <div className="space-y-1.5 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--pf-accent)]">
          {eyebrow}
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--pf-ink)] leading-snug">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-[var(--pf-muted)] leading-relaxed">{subtitle}</p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </section>
  );
};

interface MetricTileProps {
  label: string;
  value: string | number;
  helper?: string;
  accent?: 'default' | 'indigo' | 'success' | 'warning' | 'danger';
}

export const MetricTile: React.FC<MetricTileProps> = ({
  label,
  value,
  helper,
  accent = 'default',
}) => {
  const valueColorClass =
    accent === 'indigo'
      ? 'text-[var(--pf-accent)]'
      : accent === 'success'
        ? 'text-[var(--pf-success)]'
        : accent === 'warning'
          ? 'text-[var(--pf-warning)]'
          : accent === 'danger'
            ? 'text-[var(--pf-danger)]'
            : 'text-[var(--pf-ink)]';

  return (
    <div className="pf-card p-5">
      <p className="text-xs font-medium text-[var(--pf-muted)]">{label}</p>
      <p className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${valueColorClass}`}>
        {value}
      </p>
      {helper && <p className="text-xs text-[var(--pf-muted)] mt-1">{helper}</p>}
    </div>
  );
};

interface InlineAlertProps {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  children: React.ReactNode;
}

export const InlineAlert: React.FC<InlineAlertProps> = ({ tone = 'info', children }) => {
  const toneClasses =
    tone === 'success'
      ? 'bg-[var(--pf-success-soft)] border-[var(--pf-success)]/25 text-[var(--pf-success)]'
      : tone === 'warning'
        ? 'bg-[var(--pf-warning-soft)] border-[var(--pf-warning)]/25 text-[var(--pf-warning)]'
        : tone === 'danger'
          ? 'bg-[var(--pf-danger-soft)] border-[var(--pf-danger)]/25 text-[var(--pf-danger)]'
          : 'bg-[var(--pf-accent-soft)] border-[var(--pf-accent)]/25 text-[var(--pf-accent)]';

  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 leading-relaxed ${toneClasses}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};
