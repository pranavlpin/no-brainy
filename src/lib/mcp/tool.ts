import type { z } from 'zod'
import type { AuthUser } from '@/lib/types/auth'

/** Read tools need `nobrainy:read`; write tools need `nobrainy:write`. */
export type ToolAccess = 'read' | 'write'

/** What a tool handler knows about the caller. */
export interface ToolContext {
  user: AuthUser
}

/** One MCP tool: its public description, its input shape, and what it does. */
export interface ToolDef<Shape extends z.ZodRawShape = z.ZodRawShape> {
  /** snake_case name the assistant calls. */
  name: string
  /** Short human-readable label. */
  title: string
  /** What the tool does and when to use it; this is all the assistant sees. */
  description: string
  access: ToolAccess
  /** True when a write tool replaces existing data rather than only adding to it. */
  overwrites?: boolean
  input: Shape
  run: (args: z.infer<z.ZodObject<Shape>>, ctx: ToolContext) => Promise<unknown>
}

/** A tool with its input shape erased, as the registry and server hold it. */
export type AnyTool = ToolDef<z.ZodRawShape>

/** Define a tool with its handler's arguments inferred from the input shape. */
export function defineTool<Shape extends z.ZodRawShape>(def: ToolDef<Shape>): AnyTool {
  return def as unknown as AnyTool
}
