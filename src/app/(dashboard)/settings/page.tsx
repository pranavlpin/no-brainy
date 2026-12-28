'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Key,
  Eye,
  EyeOff,
  Trash2,
  Shield,
  Bell,
  PanelLeft,
  Palette,
  Paintbrush,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog } from '@/components/ui/dialog'
import { SidebarOrderSettings } from '@/components/settings/sidebar-order'
import { CoreBackupSection } from '@/components/settings/core-backup'
import { PersonalSetup } from '@/components/settings/personal-setup'
import { AssistantsCard } from '@/components/ai/assistants-card'
import { DiagnosticsCard } from '@/components/diagnostics/diagnostics-card'
import { useDiagnosticsAccess } from '@/hooks/use-diagnostics'
import { PageHeader } from '@/components/ui/workspace-states'
import {
  useApiKeyStatus,
  useSaveApiKey,
  useRemoveApiKey,
  useNotificationPreferences,
  useUpdateNotificationPreferences,
  type NotificationPreferences,
} from '@/hooks/use-settings'
import { useThemeStore, THEMES, type ThemeName } from '@/stores/theme-store'
import { useToast } from '@/hooks/use-toast'
import { useTimezoneSetting } from '@/components/timezone-sync'
import { browserTimezone } from '@/lib/dates'
import { Clock } from 'lucide-react'

function ApiKeySection() {
  const { data: status, isLoading } = useApiKeyStatus()
  const saveKey = useSaveApiKey()
  const removeKey = useRemoveApiKey()

  const [showModal, setShowModal] = useState(false)
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState('')

  const hasKey = status?.hasKey ?? false

  const handleSave = async () => {
    if (!keyInput.trim()) {
      setError('Please enter an API key.')
      return
    }
    if (!keyInput.startsWith('sk-')) {
      setError('Invalid key format. Must start with sk-')
      return
    }
    setError('')
    try {
      await saveKey.mutateAsync(keyInput)
      setKeyInput('')
      setShowModal(false)
    } catch {
      setError('Failed to save API key. Please try again.')
    }
  }

  const handleRemove = async () => {
    try {
      await removeKey.mutateAsync()
      setShowRemoveConfirm(false)
    } catch {
      // silent fail - query will reflect actual state
    }
  }

  return (
    <div className="rounded-lg border border-retro-dark/15 bg-card p-6">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
          <Key className="h-5 w-5 text-retro-blue" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-retro-dark">OpenAI API Key</h3>
            {!isLoading && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                <span
                  className={`h-2 w-2 rounded-full ${hasKey ? 'bg-green-500' : 'bg-retro-dark/40'}`}
                />
                {hasKey ? 'Configured' : 'Not set'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-retro-dark/60">
            Your API key is encrypted and stored securely. It&apos;s used only for AI features like
            note summarization, flashcard generation, and task prioritization.
          </p>

          <div className="mt-4 flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setKeyInput('')
                setError('')
                setShowKey(false)
                setShowModal(true)
              }}
            >
              {hasKey ? 'Update Key' : 'Add Key'}
            </Button>
            {hasKey && (
              <Button
                variant="ghost"
                size="sm"
                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                onClick={() => setShowRemoveConfirm(true)}
              >
                <Trash2 className="mr-1.5 h-4 w-4" />
                Remove Key
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Add / Update Key Modal */}
      <Dialog
        open={showModal}
        onClose={() => setShowModal(false)}
        title={hasKey ? 'Update OpenAI API Key' : 'Add OpenAI API Key'}
        description="Enter your OpenAI API key. It will be encrypted before being stored."
        confirmLabel="Save Key"
        onConfirm={handleSave}
      >
        <div className="space-y-3">
          <div className="relative">
            <Input
              type={showKey ? 'text' : 'password'}
              placeholder="sk-..."
              value={keyInput}
              onChange={(e) => {
                setKeyInput(e.target.value)
                setError('')
              }}
              className="pr-10"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-retro-dark/40 hover:text-retro-dark/60"
              onClick={() => setShowKey(!showKey)}
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex items-start gap-2 rounded-md bg-retro-blue/5 p-3">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-retro-dark/40" />
            <p className="text-xs text-retro-dark/60">
              Your key is encrypted with AES-256-GCM and never sent to our servers unencrypted. It
              is only used server-side to make API calls on your behalf.
            </p>
          </div>
        </div>
      </Dialog>

      {/* Remove Confirmation Dialog */}
      <Dialog
        open={showRemoveConfirm}
        onClose={() => setShowRemoveConfirm(false)}
        title="Remove API Key"
        description="Are you sure you want to remove your OpenAI API key? AI features will be disabled until you add a new key."
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={handleRemove}
      />

      {/* Model Selection */}
      {hasKey && (
        <div className="mt-4 border-t border-retro-dark/10 pt-4">
          <label className="font-mono text-xs uppercase tracking-wider text-retro-dark/60 mb-2 block">
            Default AI Model
          </label>
          <select
            value={status?.aiModel || 'gpt-4o'}
            onChange={async (e) => {
              await fetch('/api/settings/api-key', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ aiModel: e.target.value }),
              })
            }}
            className="border-2 border-retro-dark/20 bg-background px-3 py-2 text-sm font-mono w-full max-w-xs"
          >
            <option value="gpt-4o">GPT-4o (Best quality, higher cost)</option>
            <option value="gpt-4o-mini">GPT-4o Mini (Faster, cheaper)</option>
          </select>
          <p className="mt-1.5 text-xs text-retro-dark/40">
            Used for insights, budget advice, and coach. Note summarization and flashcards always
            use Mini.
          </p>
        </div>
      )}
    </div>
  )
}

const NOTIF_TOGGLE_ITEMS: {
  key: keyof NotificationPreferences
  label: string
  description: string
}[] = [
  {
    key: 'dueTasks',
    label: 'Due task reminders',
    description: 'Get notified about tasks due today',
  },
  {
    key: 'overdueTasks',
    label: 'Overdue task alerts',
    description: 'Get alerted about tasks past their due date',
  },
  {
    key: 'flashcardReminders',
    label: 'Flashcard review reminders',
    description: 'Notify when flashcards are due for review',
  },
  {
    key: 'dailyReviewReminders',
    label: 'Close-the-day reminder',
    description: 'After 8 pm, nudge you to close the day if you have not',
  },
  {
    key: 'morningBrief',
    label: 'Morning brief',
    description: 'Before 10 am, remind you to plan the day while the plan is empty',
  },
]

function NotificationPreferencesSection() {
  const { data: prefs, isLoading } = useNotificationPreferences()
  const updatePrefs = useUpdateNotificationPreferences()

  const handleToggle = (key: keyof NotificationPreferences) => {
    if (!prefs) return
    updatePrefs.mutate({ [key]: !prefs[key] })
  }

  return (
    <div className="rounded-lg border border-retro-dark/15 bg-card p-6">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
          <Bell className="h-5 w-5 text-retro-blue" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-retro-dark">Notification Preferences</h3>
          <p className="mt-1 text-sm text-retro-dark/60">
            Choose which types of notifications you want to receive.
          </p>

          {isLoading ? (
            <div className="mt-4 text-sm text-retro-dark/40">Loading...</div>
          ) : (
            <div className="mt-4 space-y-4">
              {NOTIF_TOGGLE_ITEMS.map((item) => (
                <div key={item.key} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-retro-dark">{item.label}</p>
                    <p className="text-xs text-retro-dark/60">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs?.[item.key] ?? true}
                    onClick={() => handleToggle(item.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-retro-blue focus:ring-offset-2 ${
                      prefs?.[item.key] !== false ? 'bg-retro-blue' : 'bg-retro-dark/5'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-card shadow ring-0 transition duration-200 ease-in-out ${
                        prefs?.[item.key] !== false ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              ))}

              <div
                className="space-y-3 border-t border-retro-dark/10 pt-4"
                data-testid="settings-quiet-hours"
              >
                <div>
                  <p className="text-sm font-medium text-retro-dark">Quiet hours</p>
                  <p className="text-xs text-retro-dark/60">
                    No nudges inside this window, in your timezone. It may cross midnight.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="quiet-start"
                      className="font-mono text-[11px] text-retro-dark/60"
                    >
                      From
                    </label>
                    <Input
                      id="quiet-start"
                      type="time"
                      className="h-8 w-28 font-mono text-sm"
                      value={prefs?.quietHours?.start ?? ''}
                      onChange={(e) => {
                        const start = e.target.value
                        const end = prefs?.quietHours?.end ?? '07:00'
                        updatePrefs.mutate({ quietHours: start ? { start, end } : null })
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="quiet-end" className="font-mono text-[11px] text-retro-dark/60">
                      Until
                    </label>
                    <Input
                      id="quiet-end"
                      type="time"
                      className="h-8 w-28 font-mono text-sm"
                      value={prefs?.quietHours?.end ?? ''}
                      onChange={(e) => {
                        const end = e.target.value
                        const start = prefs?.quietHours?.start ?? '22:00'
                        updatePrefs.mutate({ quietHours: end ? { start, end } : null })
                      }}
                    />
                  </div>
                  {prefs?.quietHours && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => updatePrefs.mutate({ quietHours: null })}
                    >
                      Clear
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="review-reminder-time"
                      className="font-mono text-[11px] text-retro-dark/60"
                    >
                      Close-the-day reminder after
                    </label>
                    <Input
                      id="review-reminder-time"
                      type="time"
                      className="h-8 w-28 font-mono text-sm"
                      value={prefs?.reviewReminderTime ?? '20:00'}
                      onChange={(e) => {
                        if (e.target.value)
                          updatePrefs.mutate({ reviewReminderTime: e.target.value })
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

interface ThemePreviewColors {
  accents: string[]
  sidebar: string
  pageBg: string
}

const THEME_COLORS: Record<ThemeName, ThemePreviewColors> = {
  retro: {
    accents: ['hsl(336 100% 58%)', 'hsl(52 100% 50%)', 'hsl(233 100% 59%)', 'hsl(160 100% 45%)'],
    sidebar: 'hsl(220 15% 18%)',
    pageBg: 'hsl(44 100% 95%)',
  },
  ocean: {
    accents: ['hsl(195 100% 45%)', 'hsl(45 90% 55%)', 'hsl(220 90% 50%)', 'hsl(175 70% 45%)'],
    sidebar: 'hsl(215 35% 20%)',
    pageBg: 'hsl(200 30% 96%)',
  },
  forest: {
    accents: ['hsl(340 60% 55%)', 'hsl(45 85% 50%)', 'hsl(150 60% 35%)', 'hsl(120 50% 45%)'],
    sidebar: 'hsl(150 25% 18%)',
    pageBg: 'hsl(80 25% 96%)',
  },
  sunset: {
    accents: ['hsl(340 85% 55%)', 'hsl(35 100% 55%)', 'hsl(270 70% 55%)', 'hsl(15 80% 55%)'],
    sidebar: 'hsl(270 25% 20%)',
    pageBg: 'hsl(30 40% 96%)',
  },
}

function ThemeSection() {
  const { theme, setTheme, customThemes, activeCustomThemeId } = useThemeStore()
  const toast = useToast()
  const activeCustomTheme = customThemes.find((c) => c.id === activeCustomThemeId)

  return (
    <div className="rounded-lg border border-retro-dark/15 bg-card p-6">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
          <Palette className="h-5 w-5 text-retro-blue" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-retro-dark">Color Theme</h3>
          <p className="mt-1 text-sm text-retro-dark/60">
            Choose a color palette for the app interface.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTheme(t)
                  toast.show(`Theme "${t}" applied`)
                }}
                className={`flex flex-col items-center gap-2 rounded-lg border-2 p-3 transition-all ${
                  theme === t
                    ? 'border-retro-blue ring-2 ring-retro-blue/30'
                    : 'border-retro-dark/10 hover:border-retro-dark/25'
                }`}
              >
                {/* Mini layout preview */}
                <div className="flex h-10 w-full overflow-hidden rounded border border-black/10">
                  {/* Sidebar slice */}
                  <div
                    className="w-1/4 h-full"
                    style={{ backgroundColor: THEME_COLORS[t].sidebar }}
                  />
                  {/* Page background */}
                  <div
                    className="flex-1 h-full flex items-center justify-center gap-1 px-1"
                    style={{ backgroundColor: THEME_COLORS[t].pageBg }}
                  >
                    {THEME_COLORS[t].accents.map((color, i) => (
                      <span
                        key={i}
                        className="h-3 w-3 rounded-full border border-black/10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
                <span className="text-xs font-medium capitalize text-retro-dark">{t}</span>
              </button>
            ))}
          </div>

          {/* Custom theme indicator + Customize button */}
          <div className="mt-4 flex items-center gap-3 border-t border-retro-dark/10 pt-4">
            <Link href="/settings/theme-builder">
              <Button variant="outline" size="sm" className="gap-1.5">
                <Paintbrush className="h-4 w-4" />
                Customize
              </Button>
            </Link>
            {theme === 'custom' && activeCustomTheme && (
              <span className="text-xs text-retro-dark/60">
                Active:{' '}
                <span className="font-medium text-retro-dark">{activeCustomTheme.name}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function TimezoneSection() {
  const { data, isLoading } = useTimezoneSetting()
  const local = browserTimezone()
  const effective = data?.effective ?? local
  const mismatch = !!data && data.timezone !== local

  return (
    <div
      className="rounded-lg border border-retro-dark/15 bg-card p-6"
      data-testid="settings-timezone"
    >
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-retro-blue/10">
          <Clock className="h-5 w-5 text-retro-blue" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-retro-dark">Day boundary</h3>
          <p className="mt-1 text-sm text-retro-dark/60">
            Today, carry-forward, reviews, and reminders follow this timezone. It is detected from
            your browser and saved automatically.
          </p>
          <p className="mt-3 font-mono text-sm text-retro-dark">
            {isLoading ? 'Detecting…' : effective}
            {mismatch && (
              <span className="ml-2 text-xs text-retro-dark/50">(syncing from {local})</span>
            )}
          </p>
          <p className="mt-1 text-xs text-retro-dark/40">
            Plans and reviews recorded before this change keep their original dates.
          </p>
        </div>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const { data: diagnosticsAccess } = useDiagnosticsAccess()
  return (
    <div className="mx-auto max-w-2xl space-y-8 py-8">
      <PageHeader
        eyebrow="You"
        title="Settings"
        description="Your account, your defaults, and a copy of your progress."
      />

      {/* AI Configuration */}
      <section>
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">
          AI Configuration
        </h2>
        <ApiKeySection />
      </section>

      {/* Use NoBrainy from Claude or ChatGPT */}
      <section id="ai-assistants">
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">AI assistants</h2>
        <AssistantsCard />
      </section>

      {/* Site-wide performance and crash reports, for the administrator only */}
      {diagnosticsAccess?.admin && (
        <section id="diagnostics">
          <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Diagnostics</h2>
          <DiagnosticsCard />
        </section>
      )}

      {/* Personal setup */}
      <section id="personal-setup">
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Personal setup</h2>
        <PersonalSetup />
      </section>

      {/* Day boundary */}
      <section>
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Time</h2>
        <TimezoneSection />
      </section>

      {/* Sidebar Order */}
      <section>
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Sidebar</h2>
        <SidebarOrderSettings />
      </section>

      {/* Theme */}
      <section>
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Theme</h2>
        <ThemeSection />
      </section>

      {/* Notification Preferences */}
      <section>
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Notifications</h2>
        <NotificationPreferencesSection />
      </section>

      {/* Backup */}
      <section id="backup">
        <h2 className="font-display mb-4 text-lg font-semibold text-retro-dark">Backup</h2>
        <CoreBackupSection />
      </section>
    </div>
  )
}
