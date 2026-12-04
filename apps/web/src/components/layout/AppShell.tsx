import type { MouseEvent, ReactNode } from 'react';
import { Activity } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/helpers/cn';

export interface AppNavItem {
  label: string;
  href: string;
  isActive?: boolean;
}

export interface AppShellProps {
  children: ReactNode;
  brandTitle?: string;
  environmentBadge?: string;
  navItems?: AppNavItem[];
  headerActions?: ReactNode;
  onNavigate?: (href: string) => void;
  className?: string;
}

/**
 * Top-level application frame providing sticky brand header, primary navigation,
 * optional workspace/session actions slot, and centered responsive page viewport.
 */
export function AppShell({
  children,
  brandTitle = 'Sonrisa Pulse Alerts',
  environmentBadge,
  navItems = [],
  headerActions,
  onNavigate,
  className,
}: AppShellProps) {
  function handleNavClick(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (!onNavigate) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  }

  return (
    <div className={cn('flex min-h-screen flex-col bg-background text-foreground', className)}>
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Activity className="size-5 text-primary" aria-hidden="true" />
              <a
                href="/"
                onClick={(e) => handleNavClick(e, '/')}
                className="text-sm font-semibold tracking-tight hover:opacity-90"
              >
                {brandTitle}
              </a>
              {environmentBadge ? (
                <Badge variant="secondary">{environmentBadge}</Badge>
              ) : null}
            </div>

            {navItems.length > 0 ? (
              <nav aria-label="Primary navigation" className="flex items-center gap-1">
                {navItems.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    aria-current={item.isActive ? 'page' : undefined}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                      item.isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            ) : null}
          </div>

          {headerActions ? (
            <div className="flex items-center gap-2">{headerActions}</div>
          ) : null}
        </div>
        <Separator />
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 py-8">
        {children}
      </main>
    </div>
  );
}
