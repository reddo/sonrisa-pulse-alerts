import { Building2, Check, ChevronDown, LogIn, LogOut } from 'lucide-react';
import type { AuthenticatedUserSession } from '@sonrisa/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { formatIdentifierLabel } from '@/helpers/format-label';

export interface WorkspaceHeaderControlsProps {
  session: AuthenticatedUserSession | null | undefined;
  isSwitchingWorkspace?: boolean;
  isLoggingOut?: boolean;
  onSwitchWorkspace: (workspaceId: string) => void;
  onLogout: () => void;
  onSignInClick: () => void;
}

/**
 * Header control bar rendered in `AppShell`'s `headerActions` slot.
 * Displays active workspace switcher, effective user role badge (`Ops Admin` / `Workspace Admin` / `Member`),
 * and Sign In / Sign Out triggers.
 */
export function WorkspaceHeaderControls({
  session,
  isSwitchingWorkspace = false,
  isLoggingOut = false,
  onSwitchWorkspace,
  onLogout,
  onSignInClick,
}: WorkspaceHeaderControlsProps) {
  if (!session) {
    return (
      <Button size="sm" variant="outline" onClick={onSignInClick}>
        <LogIn data-icon="inline-start" />
        Sign In
      </Button>
    );
  }

  const effectiveRole = session.user.isOpsAdmin
    ? 'ops_admin'
    : session.activeWorkspace.role;

  return (
    <div className="flex items-center gap-2">
      <Badge variant={session.user.isOpsAdmin ? 'default' : 'secondary'}>
        {formatIdentifierLabel(effectiveRole)}
      </Badge>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={isSwitchingWorkspace || isLoggingOut}>
            {isSwitchingWorkspace || isLoggingOut ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Building2 data-icon="inline-start" />
            )}
            <span className="max-w-36 truncate">{session.activeWorkspace.workspaceName}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{session.user.email}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
            {session.memberships.map((membership) => {
              const isCurrent =
                membership.workspaceId === session.activeWorkspace.workspaceId;
              return (
                <DropdownMenuItem
                  key={membership.workspaceId}
                  onSelect={() => {
                    if (!isCurrent) {
                      onSwitchWorkspace(membership.workspaceId);
                    }
                  }}
                >
                  {isCurrent ? <Check /> : null}
                  <span className="truncate">{membership.workspaceName}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>

          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={onLogout}>
              <LogOut />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
