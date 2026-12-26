'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  type ActiveSession,
  fetchActiveSessions,
  revokeOtherSessions,
  revokeSession,
} from '@/lib/api/sessions'
import { describeUserAgent } from '@/lib/describe-user-agent'
import { useAuthStore } from '@/store/auth.store'

const ACTIVE_SESSIONS_QUERY_KEY = ['active-sessions'] as const

const SESSION_DATE_FORMAT = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
} as const

function useSessionDeviceName() {
  const t = useTranslations('account.settings.sessions')
  return function describeSessionDevice(activeSession: ActiveSession): string {
    const { browserName, operatingSystemName } = describeUserAgent(activeSession.userAgent)
    if (browserName && operatingSystemName) {
      return t('deviceDescription', { browser: browserName, operatingSystem: operatingSystemName })
    }
    return browserName ?? operatingSystemName ?? t('unknownDevice')
  }
}

interface ActiveSessionRowProps {
  activeSession: ActiveSession
  deviceName: string
  isRevokePending: boolean
  onRevokeSession: (sessionId: string) => void
}

function ActiveSessionRow({
  activeSession,
  deviceName,
  isRevokePending,
  onRevokeSession,
}: ActiveSessionRowProps) {
  const t = useTranslations('account.settings.sessions')
  const format = useFormatter()
  // Rendered only after the client-side fetch, so the browser's own zone is safe to use
  // and shows each time as the person experienced it (no global timeZone is configured).
  const sessionDateFormat = {
    ...SESSION_DATE_FORMAT,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }

  function handleRevokeClick() {
    onRevokeSession(activeSession.id)
  }

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          {deviceName}
          {activeSession.isCurrent && <Badge variant="secondary">{t('currentSessionBadge')}</Badge>}
        </p>
        <p className="text-xs text-muted-foreground">
          {t.rich('lastActive', {
            date: () => (
              <time dateTime={activeSession.lastActiveAt}>
                {format.dateTime(new Date(activeSession.lastActiveAt), sessionDateFormat)}
              </time>
            ),
          })}
          {' · '}
          {t.rich('signedIn', {
            date: () => (
              <time dateTime={activeSession.signedInAt}>
                {format.dateTime(new Date(activeSession.signedInAt), sessionDateFormat)}
              </time>
            ),
          })}
        </p>
        {activeSession.ipPrefix && (
          <p className="text-xs text-muted-foreground">
            {t('networkPrefix', { ipPrefix: activeSession.ipPrefix })}
          </p>
        )}
      </div>
      {!activeSession.isCurrent && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRevokeClick}
          disabled={isRevokePending}
          aria-label={t('signOutSessionLabel', { device: deviceName })}
        >
          {t('signOutSessionButton')}
        </Button>
      )}
    </li>
  )
}

export function ActiveSessionsCard() {
  const t = useTranslations('account.settings.sessions')
  const accessToken = useAuthStore((state) => state.accessToken)
  const queryClient = useQueryClient()
  const describeSessionDevice = useSessionDeviceName()

  const activeSessionsQuery = useQuery({
    queryKey: ACTIVE_SESSIONS_QUERY_KEY,
    queryFn: () => fetchActiveSessions(accessToken ?? ''),
    enabled: accessToken !== null,
  })

  function refreshSessionsList() {
    return queryClient.invalidateQueries({ queryKey: ACTIVE_SESSIONS_QUERY_KEY })
  }

  const revokeSessionMutation = useMutation({
    mutationFn: (sessionId: string) => revokeSession(accessToken ?? '', sessionId),
    onSuccess: () => toast.success(t('revokeSuccess')),
    onError: () => toast.error(t('revokeError')),
    onSettled: refreshSessionsList,
  })

  const revokeOtherSessionsMutation = useMutation({
    mutationFn: () => revokeOtherSessions(accessToken ?? ''),
    onSuccess: () => toast.success(t('revokeOthersSuccess')),
    onError: () => toast.error(t('revokeError')),
    onSettled: refreshSessionsList,
  })

  function handleRevokeSession(sessionId: string) {
    revokeSessionMutation.mutate(sessionId)
  }

  function handleRevokeOtherSessions() {
    revokeOtherSessionsMutation.mutate()
  }

  const activeSessions = activeSessionsQuery.data ?? []
  const hasOtherSessions = activeSessions.some((activeSession) => !activeSession.isCurrent)
  const isAnyRevokePending =
    revokeSessionMutation.isPending || revokeOtherSessionsMutation.isPending

  return (
    <section
      aria-labelledby="active-sessions-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6"
    >
      <div>
        <h3 id="active-sessions-heading" className="text-lg font-medium text-foreground">
          {t('title')}
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('description')}</p>
      </div>

      {activeSessionsQuery.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('loading')}
        </p>
      )}

      {activeSessionsQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t('loadError')}
        </p>
      )}

      {activeSessionsQuery.isSuccess && (
        <>
          <ul role="list" aria-label={t('listLabel')} className="divide-y divide-border">
            {activeSessions.map((activeSession) => (
              <ActiveSessionRow
                key={activeSession.id}
                activeSession={activeSession}
                deviceName={describeSessionDevice(activeSession)}
                isRevokePending={isAnyRevokePending}
                onRevokeSession={handleRevokeSession}
              />
            ))}
          </ul>
          {hasOtherSessions ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleRevokeOtherSessions}
              disabled={isAnyRevokePending}
            >
              {revokeOtherSessionsMutation.isPending ? t('signingOut') : t('signOutOthersButton')}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">{t('noOtherSessions')}</p>
          )}
        </>
      )}
    </section>
  )
}
