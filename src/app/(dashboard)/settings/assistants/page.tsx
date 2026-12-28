'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { McpConnections } from '@/components/ai/mcp-connections'
import { McpUsage } from '@/components/ai/mcp-usage'
import { PageHeader } from '@/components/ui/workspace-states'

export default function AssistantsPage() {
  return (
    <div data-testid="assistants-page" className="mx-auto max-w-3xl space-y-8 py-8">
      <div>
        <Link
          href="/settings"
          className="mb-3 inline-flex items-center gap-1.5 rounded text-sm text-retro-dark/60 hover:text-retro-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-retro-blue"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Settings
        </Link>
        <PageHeader
          eyebrow="Settings"
          title="AI assistants"
          description="Use NoBrainy from Claude or ChatGPT, see which apps are connected, and what they have been doing."
        />
      </div>

      <section aria-label="Connect and connected apps">
        <McpConnections />
      </section>

      <section aria-labelledby="assistants-usage-title">
        <h2
          id="assistants-usage-title"
          className="font-display mb-4 text-lg font-semibold text-retro-dark"
        >
          Usage
        </h2>
        <McpUsage />
      </section>
    </div>
  )
}
