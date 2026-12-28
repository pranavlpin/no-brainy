import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isAllowedRedirectUri } from '@/lib/oauth/redirects'

/** Registrations accepted per hour across the whole app; the endpoint is public. */
export const REGISTRATION_CAP_PER_HOUR = 30
const DEFAULT_CLIENT_NAME = 'AI assistant'

const registrationSchema = z
  .object({
    redirect_uris: z.array(z.string().min(1).max(2000)).min(1).max(10),
    client_name: z.string().max(200).optional(),
  })
  .passthrough()

/** Outcome of a dynamic client registration request (RFC 7591). */
export type RegistrationResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: number; error: string; description: string }

function cleanName(raw: string | undefined): string {
  const name = (raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || DEFAULT_CLIENT_NAME
}

/**
 * Register an OAuth client. Every client is public (PKCE, no secret) whatever
 * it asked for, and every redirect URI must be on the allowlist.
 */
export async function registerClient(
  input: unknown,
  now: Date = new Date()
): Promise<RegistrationResult> {
  const parsed = registrationSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'invalid_client_metadata',
      description: 'redirect_uris must be a list of 1 to 10 addresses',
    }
  }
  const redirectUris = [...new Set(parsed.data.redirect_uris)]
  const refused = redirectUris.find((uri) => !isAllowedRedirectUri(uri))
  if (refused) {
    return {
      ok: false,
      status: 400,
      error: 'invalid_redirect_uri',
      description: `Redirect URI is not allowed: ${refused.slice(0, 200)}`,
    }
  }

  const recent = await prisma.oAuthClient.count({
    where: { createdAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) } },
  })
  if (recent >= REGISTRATION_CAP_PER_HOUR) {
    return {
      ok: false,
      status: 429,
      error: 'temporarily_unavailable',
      description: 'Too many client registrations. Try again in an hour.',
    }
  }

  const client = await prisma.oAuthClient.create({
    data: { name: cleanName(parsed.data.client_name), redirectUris },
  })
  return {
    ok: true,
    body: {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
  }
}
