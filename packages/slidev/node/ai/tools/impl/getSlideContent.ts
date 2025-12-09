/* ---------------------------------------------------------------------------------------------
 *  Get Slide Content Tool
 *  Retrieves the content of a specific slide
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolDefinition, ToolInvocationOptions, ToolResult } from '../types'
import { defineToolDefinition, ToolRegistry } from '../registry'
import { ToolCategory, ToolName } from '../types'

/**
 * Input parameters for get slide content
 */
export interface GetSlideContentInput {
  /** Slide number (1-indexed), or 'current' for current slide */
  slideNumber: number | 'current'
  /** Whether to include frontmatter */
  includeFrontmatter?: boolean
}

/**
 * Tool definition
 */
const definition: ToolDefinition = defineToolDefinition(
  ToolName.GetSlideContent,
  'Get the markdown content of a specific slide. Use this to read slide content before making modifications.',
  {
    slideNumber: {
      type: 'number',
      description: 'The slide number to read (1-indexed). Use 0 or "current" for the current slide.',
    },
    includeFrontmatter: {
      type: 'boolean',
      description: 'Whether to include the slide frontmatter (default: true)',
      default: true,
    },
  },
  ['slideNumber'],
  ['slide-reading'],
)

/**
 * Get slide content tool implementation
 */
export class GetSlideContentTool implements ITool<GetSlideContentInput> {
  static readonly toolName = ToolName.GetSlideContent

  readonly name = ToolName.GetSlideContent
  readonly definition = definition

  validateInput(input: unknown): GetSlideContentInput | { error: string } {
    const data = input as Record<string, unknown>

    const slideNumber = data.slideNumber
    if (slideNumber !== 'current' && (typeof slideNumber !== 'number' || slideNumber < 0)) {
      return { error: 'slideNumber must be a non-negative number or "current"' }
    }

    return {
      slideNumber: slideNumber === 0 ? 'current' : slideNumber as number | 'current',
      includeFrontmatter: data.includeFrontmatter !== false,
    }
  }

  prepareInvocation(input: GetSlideContentInput): { message: string } {
    const slideDesc = input.slideNumber === 'current' ? 'current slide' : `slide ${input.slideNumber}`
    return {
      message: `Reading ${slideDesc} content`,
    }
  }

  async invoke(options: ToolInvocationOptions<GetSlideContentInput>): Promise<ToolResult> {
    const { input, toolCallId, slideContext } = options

    if (!slideContext) {
      return {
        toolCallId,
        content: 'Error: No slide context available',
        isError: true,
      }
    }

    const slideNumber = input.slideNumber === 'current'
      ? slideContext.currentSlideNo
      : input.slideNumber

    if (slideNumber > slideContext.totalSlides) {
      return {
        toolCallId,
        content: `Error: Slide ${slideNumber} does not exist. Total slides: ${slideContext.totalSlides}`,
        isError: true,
      }
    }

    // For current slide, we have the content in context
    if (slideNumber === slideContext.currentSlideNo) {
      let content = ''
      if (input.includeFrontmatter && slideContext.currentSlideFrontmatter) {
        content = `---\n${slideContext.currentSlideFrontmatter}\n---\n\n`
      }
      content += slideContext.currentSlideContent || ''

      return {
        toolCallId,
        content: [
          {
            type: 'markdown',
            markdown: `## Slide ${slideNumber} Content\n\n\`\`\`markdown\n${content}\n\`\`\``,
          },
        ],
      }
    }

    // For other slides, return a request to fetch
    return {
      toolCallId,
      content: [
        {
          type: 'json',
          data: {
            action: 'getSlideContent',
            slideNumber,
            includeFrontmatter: input.includeFrontmatter,
          },
        },
      ],
    }
  }
}

// Register the tool
ToolRegistry.register(new GetSlideContentTool(), ToolCategory.SlideNavigation)
