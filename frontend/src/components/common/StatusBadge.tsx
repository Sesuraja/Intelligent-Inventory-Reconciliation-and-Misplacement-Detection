import { CheckCircle2, MapPin, Search, Radio, GitBranch, ShieldCheck, ClipboardCheck, CircleHelp, Circle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type Badge = [label: string, tone: string, icon: LucideIcon];
const states: Record<string, Badge> = {
  IN_PLACE: ['Detected & In Place', 'ok', CheckCircle2],
  PRESENT_OK: ['Detected & In Place', 'ok', CheckCircle2],
  MISPLACED: ['Misplaced', 'warn', MapPin],
  LIKELY_MISSING: ['Missing', 'danger', Search],
  LIKELY_ABSENT_OR_MISPLACED: ['Review location', 'warn', MapPin],
  POSSIBLE_UNREAD: ['Possible unread', 'hardware', Radio],
  LIKELY_UNREAD: ['Possible unread', 'hardware', Radio],
  AMBIGUOUS: ['Ambiguous', 'review', GitBranch],
  UNCERTAIN_VERIFY: ['Needs verification', 'review', CircleHelp],
  PENDING_VERIFICATION: ['Pending verification', 'review', ClipboardCheck],
  VERIFIED: ['Verified', 'ok', ShieldCheck],
  AI_ANALYZED: ['AI analysed', 'review', CircleHelp],
  RESOLVED: ['Resolved', 'neutral', CheckCircle2],
};
export function StatusBadge({ status, showIcon = true }: { status: string; showIcon?: boolean }) {
  const [label, tone, Icon] = states[status?.toUpperCase()] || [status || 'Unknown', 'neutral', Circle];
  return <span className={'status-pill tone-' + tone}>{showIcon && <Icon size={14} aria-hidden="true"/>}{label}</span>;
}

