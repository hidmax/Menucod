import {
  Building2,
  LayoutDashboard,
  Palette,
  QrCode,
  ReceiptText,
  ScrollText,
  UsersRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

import type { NavKey } from "@/lib/dashboard/nav";

export const NAV_ICONS: Record<NavKey, LucideIcon> = {
  overview: LayoutDashboard,
  organizations: Building2,
  menu: UtensilsCrossed,
  settings: Palette,
  qr: QrCode,
  staff: UsersRound,
  billing: ReceiptText,
  audit: ScrollText,
};
