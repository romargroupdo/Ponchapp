import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { ConfirmHost } from "@/components/confirm";
import { Logo } from "@/components/brand/logo";
import { SidebarNav } from "@/components/panel/sidebar-nav";
import { CompanySwitcher } from "@/components/panel/company-switcher";
import { UserMenu } from "@/components/panel/user-menu";
import { MobileNav } from "@/components/panel/mobile-nav";

export default async function PanelLayout({ children }: LayoutProps<"/">) {
  const ctx = await requireStaff();
  const userMenu = <UserMenu name={ctx.user.fullName} email={ctx.user.email} roleLabel={ROLE_LABELS[ctx.role]} />;
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 border-r border-sidebar-border bg-sidebar p-5 lg:flex">
        <Link href="/" className="px-1">
          <Logo size="md" />
        </Link>
        <CompanySwitcher companies={ctx.companies} active={ctx.company} />
        <div className="flex-1 overflow-y-auto">
          <SidebarNav role={ctx.role} />
        </div>
        {userMenu}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-brand-line bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <MobileNav role={ctx.role} footer={userMenu} />
          <Logo size="sm" />
          <span className="ml-auto truncate text-sm font-bold text-brand-muted">{ctx.company.name}</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-8 lg:py-10">{children}</main>
      </div>
      <ConfirmHost />
    </div>
  );
}
