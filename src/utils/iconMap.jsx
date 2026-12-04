import React from 'react';
import {
  Sparkles,
  GraduationCap,
  Briefcase,
  Users,
  Store,
  ScanLine,
  PiggyBank,
  Gauge,
  ShieldCheck,
  Utensils,
  Train,
  Home,
  TrendingUp,
  CalendarClock,
  Receipt,
  Wallet,
  QrCode,
  FileText,
  LineChart,
  Package,
  Lock,
  Cpu
} from 'lucide-react';

const ICON_REGISTRY = {
  Sparkles,
  GraduationCap,
  Briefcase,
  Users,
  Store,
  ScanLine,
  PiggyBank,
  Gauge,
  ShieldCheck,
  Utensils,
  Train,
  Home,
  TrendingUp,
  CalendarClock,
  Receipt,
  Wallet,
  QrCode,
  FileText,
  LineChart,
  Package,
  Lock,
  Cpu
};

export function PersonaIcon({ name, size = 18, className = '' }) {
  const IconComponent = ICON_REGISTRY[name] || Sparkles;
  return <IconComponent size={size} className={className} />;
}
