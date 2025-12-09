/* ---------------------------------------------------------------------------------------------
 *  Insert Slide Tool
 *  Inserts a new slide at a specific position
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolDefinition, ToolInvocationOptions, ToolResult } from '../types'
import { defineToolDefinition, ToolRegistry } from '../registry'
import { ToolCategory, ToolName } from '../types'

/**
 * Input parameters for insert slide
 */
export interface InsertSlideInput {
  /** Position to insert the slide (1-indexed). Use 0 or -1 to append at the end */
  position: number
  /** Content for the new slide (markdown) */
  content: string
  /** Optional layout for the slide */
  layout?: string
}

/**
 * Tool definition
 */
const definition: ToolDefinition = defineToolDefinition(
  ToolName.InsertSlide,
  'Insert a new slide at a specific position. Use this to add new slides to the presentation.',
  {
    position: {
      type: 'number',
      description: 'Position to insert the slide (1-indexed). Use 0 or -1 to append at the end.',
    },
    content: {
      type: 'string',
      description: 'The markdown content for the new slide',
    },
    layout: {
      type: 'string',
      description: 'Optional layout name for the slide (e.g., "cover", "center", "two-cols")',
    },
  },
  ['position', 'content'],
  ['slide-editing'],
)

/**
 * Insert slide tool implementation
 */
export class InsertSlideTool implements ITool<InsertSlideInput> {
  static readonly toolName = ToolName.InsertSlide

  readonly name = ToolName.InsertSlide
  readonly definition = definition

  validateInput(input: unknown): InsertSlideInput | { error: string } {
    const data = input as Record<string, unknown>

    if (typeof data.position !== 'number') {
      return { error: 'position must be a number' }
    }

    if (typeof data.content !== 'string') {
      return { error: 'content must be a string' }
    }

    if (data.layout !== undefined && typeof data.layout !== 'string') {
      return { error: 'layout must be a string' }
    }

    return {
      position: data.position,
      content: data.content,
      layout: data.layout as string | undefined,
    }
  }

  prepareInvocation(input: InsertSlideInput): { message: string } {
    const posDesc = input.position <= 0 ? 'at the end' : `at position ${input.position}`
    return {
      message: `Inserting new slide ${posDesc}`,
    }
  }

  async invoke(options: ToolInvocationOptions<InsertSlideInput>): Promise<ToolResult> {
    const { input, toolCallId, slideContext } = options

    if (!slideContext) {
      return {
        toolCallId,
        content: 'Error: No slide context available',
        isError: true,
      }
    }

    // Normalize position
    let position = input.position
    if (position <= 0 || position > slideContext.totalSlides + 1) {
      position = slideContext.totalSlides + 1 // Append at end
    }

    // Build slide content with optional layout
    let slideContent = input.content
    if (input.layout) {
      // Add layout to frontmatter if not already present
      if (!slideContent.startsWith('---')) {
        slideContent = `---\nlayout: ${input.layout}\n---\n\n${slideContent}`
      }
    }

    return {
      toolCallId,
      content: [
        {
          type: 'json',
          data: {
            action: 'insertSlide',
            position,
            content: slideContent,
            layout: input.layout,
          },
        },
        {
          type: 'text',
          text: `Successfully prepared to insert new slide at position ${position}`,
        },
      ],
    }
  }
}

// Register the tool
ToolRegistry.register(new InsertSlideTool(), ToolCategory.SlideEditing)
