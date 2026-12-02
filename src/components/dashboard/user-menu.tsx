import { LogOut } from "lucide-react";

import { logoutAction } from "@/app/actions/auth";
import { RoleBadge } from "@/components/ui/badge";
import type { AuthUser } from "@/lib/auth/guards";

function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}

/** Меню пользователя: имя, email, роль на русском и выход. */
export function UserMenu({ user }: { user: Pick<AuthUser, "name" | "email" | "globalRole"> }) {
  return (
    <details className="group relative">
      <summary
        aria-label={`Меню пользователя: ${user.name}`}
        className="flex size-10 cursor-pointer list-none items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-[#c9c3ff] ring-1 ring-primary/40 transition-colors hover:bg-primary/30 [&::-webkit-details-marker]:hidden"
      >
        {initials(user.name)}
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-line-strong bg-raised p-4 shadow-2xl">
        <p className="truncate text-sm font-semibold text-fg">{user.name}</p>
        <p className="truncate text-xs text-muted">{user.email}</p>
        <div className="mt-2">
          <RoleBadge role={user.globalRole} />
        </div>
        <form action={logoutAction} className="mt-3 border-t border-line pt-3">
          <button className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg">
            <LogOut aria-hidden="true" className="size-4" />
            Выйти
          </button>
        </form>
      </div>
    </details>
  );
}
