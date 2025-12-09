/* ---------------------------------------------------------------------------------------------
 *  Update Slide Content Tool
 *  Updates the content of a specific slide
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolDefinition, ToolInvocationOptions, ToolResult } from '../types'
import { defineToolDefinition, ToolRegistry } from '../registry'
import { ToolCategory, ToolName } from '../types'

/**
 * Input parameters for update slide content
 */
export interface UpdateSlideContentInput {
  /** Slide number (1-indexed) */
  slideNumber: number
  /** New content for the slide (markdown) */
  content: string
  /** Whether to replace or append content */
  mode?: 'replace' | 'append' | 'prepend'
}

/**
 * Tool definition
 */
const definition: ToolDefinition = defineToolDefinition(
  ToolName.UpdateSlideContent,
  'Update the content of a specific slide. Use this to modify slide text, add elements, or completely replace the slide content.',
  {
    slideNumber: {
      type: 'number',
      description: 'The slide number to update (1-indexed)',
    },
    content: {
      type: 'string',
      description: 'The new markdown content for the slide',
    },
    mode: {
      type: 'string',
      description: 'How to apply the content: "replace" (default), "append", or "prepend"',
      enum: ['replace', 'append', 'prepend'],
      default: 'replace',
    },
  },
  ['slideNumber', 'content'],
  ['slide-editing'],
)

/**
 * Update slide content tool implementation
 */
export class UpdateSlideContentTool implements ITool<UpdateSlideContentInput> {
  static readonly toolName = ToolName.UpdateSlideContent

  readonly name = ToolName.UpdateSlideContent
  readonly definition = definition

  validateInput(input: unknown): UpdateSlideContentInput | { error: string } {
    const data = input as Record<string, unknown>

    if (typeof data.slideNumber !== 'number' || data.slideNumber < 1) {
      return { error: 'slideNumber must be a positive number' }
    }

    if (typeof data.content !== 'string') {
      return { error: 'content must be a string' }
    }

    const mode = data.mode as string | undefined
    if (mode && !['replace', 'append', 'prepend'].includes(mode)) {
      return { error: 'mode must be "replace", "append", or "prepend"' }
    }

    return {
      slideNumber: data.slideNumber,
      content: data.content,
      mode: (mode || 'replace') as 'replace' | 'append' | 'prepend',
    }
  }

  prepareInvocation(input: UpdateSlideContentInput): { message: string } {
    return {
      message: `Updating slide ${input.slideNumber} content (${input.mode || 'replace'} mode)`,
    }
  }

  async invoke(options: ToolInvocationOptions<UpdateSlideContentInput>): Promise<ToolResult> {
    const { input, toolCallId, slideContext } = options

    if (!slideContext) {
      return {
        toolCallId,
        content: 'Error: No slide context available',
        isError: true,
      }
    }

    if (input.slideNumber > slideContext.totalSlides) {
      return {
        toolCallId,
        content: `Error: Slide ${input.slideNumber} does not exist. Total slides: ${slideContext.totalSlides}`,
        isError: true,
      }
    }

    // Return the content to be applied
    // The actual application will be handled by the frontend
    return {
      toolCallId,
      content: [
        {
          type: 'json',
          data: {
            action: 'updateSlideContent',
            slideNumber: input.slideNumber,
            content: input.content,
            mode: input.mode || 'replace',
          },
        },
        {
          type: 'text',
          text: `Successfully prepared update for slide ${input.slideNumber}`,
        },
      ],
    }
  }
}

// Register the tool
ToolRegistry.register(new UpdateSlideContentTool(), ToolCategory.SlideEditing)
