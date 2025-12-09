/* ---------------------------------------------------------------------------------------------
 *  Get Project Info Tool
 *  Retrieves information about the Slidev project
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolDefinition, ToolInvocationOptions, ToolResult } from '../types'
import { defineToolDefinition, ToolRegistry } from '../registry'
import { ToolCategory, ToolName } from '../types'

/**
 * Input parameters for get project info
 */
export interface GetProjectInfoInput {
  /** What information to retrieve */
  include?: ('slides' | 'theme' | 'config' | 'all')[]
}

/**
 * Tool definition
 */
const definition: ToolDefinition = defineToolDefinition(
  ToolName.GetProjectInfo,
  'Get information about the Slidev presentation project, including slide count, theme, and configuration.',
  {
    include: {
      type: 'array',
      description: 'What information to include: "slides", "theme", "config", or "all" (default)',
      items: {
        type: 'string',
        enum: ['slides', 'theme', 'config', 'all'],
      },
    },
  },
  [],
  ['utility'],
)

/**
 * Get project info tool implementation
 */
export class GetProjectInfoTool implements ITool<GetProjectInfoInput> {
  static readonly toolName = ToolName.GetProjectInfo

  readonly name = ToolName.GetProjectInfo
  readonly definition = definition

  validateInput(input: unknown): GetProjectInfoInput | { error: string } {
    const data = input as Record<string, unknown>

    if (data.include !== undefined) {
      if (!Array.isArray(data.include)) {
        return { error: 'include must be an array' }
      }
      const validOptions = ['slides', 'theme', 'config', 'all']
      for (const item of data.include) {
        if (!validOptions.includes(item as string)) {
          return { error: `Invalid include option: ${item}` }
        }
      }
    }

    return {
      include: (data.include as GetProjectInfoInput['include']) || ['all'],
    }
  }

  prepareInvocation(_input: GetProjectInfoInput): { message: string } {
    return {
      message: 'Retrieving project information',
    }
  }

  async invoke(options: ToolInvocationOptions<GetProjectInfoInput>): Promise<ToolResult> {
    const { input, toolCallId, slideContext } = options

    if (!slideContext) {
      return {
        toolCallId,
        content: 'Error: No slide context available',
        isError: true,
      }
    }

    const includeAll = !input.include || input.include.includes('all')
    const info: Record<string, unknown> = {}

    if (includeAll || input.include?.includes('slides')) {
      info.slides = {
        total: slideContext.totalSlides,
        current: slideContext.currentSlideNo,
      }
    }

    if (includeAll || input.include?.includes('config')) {
      info.project = {
        root: slideContext.projectRoot,
        slidesFile: slideContext.slidesFilePath,
      }
    }

    const infoText = Object.entries(info)
      .map(([key, value]) => `**${key}**: ${JSON.stringify(value, null, 2)}`)
      .join('\n\n')

    return {
      toolCallId,
      content: [
        {
          type: 'markdown',
          markdown: `## Project Information\n\n${infoText}`,
        },
        {
          type: 'json',
          data: info,
        },
      ],
    }
  }
}

// Register the tool
ToolRegistry.register(new GetProjectInfoTool(), ToolCategory.Utility)
