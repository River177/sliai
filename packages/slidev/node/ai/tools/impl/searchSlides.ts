/* ---------------------------------------------------------------------------------------------
 *  Search Slides Tool
 *  Searches for content across all slides
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolDefinition, ToolInvocationOptions, ToolResult } from '../types'
import { defineToolDefinition, ToolRegistry } from '../registry'
import { ToolCategory, ToolName } from '../types'

/**
 * Input parameters for search slides
 */
export interface SearchSlidesInput {
  /** Search query */
  query: string
  /** Whether to use regex */
  regex?: boolean
  /** Case sensitive search */
  caseSensitive?: boolean
}

/**
 * Tool definition
 */
const definition: ToolDefinition = defineToolDefinition(
  ToolName.SearchSlides,
  'Search for content across all slides in the presentation. Returns matching slides with their content.',
  {
    query: {
      type: 'string',
      description: 'The search query (text or regex pattern)',
    },
    regex: {
      type: 'boolean',
      description: 'Whether to treat the query as a regular expression (default: false)',
      default: false,
    },
    caseSensitive: {
      type: 'boolean',
      description: 'Whether the search should be case sensitive (default: false)',
      default: false,
    },
  },
  ['query'],
  ['utility', 'search'],
)

/**
 * Search slides tool implementation
 */
export class SearchSlidesTool implements ITool<SearchSlidesInput> {
  static readonly toolName = ToolName.SearchSlides

  readonly name = ToolName.SearchSlides
  readonly definition = definition

  validateInput(input: unknown): SearchSlidesInput | { error: string } {
    const data = input as Record<string, unknown>

    if (typeof data.query !== 'string' || data.query.trim() === '') {
      return { error: 'query must be a non-empty string' }
    }

    // Validate regex if provided
    if (data.regex) {
      try {
        // Test if the regex pattern is valid
        const _testRegex = new RegExp(data.query)
        void _testRegex // Suppress unused variable warning
      }
      catch {
        return { error: `Invalid regex pattern: ${data.query}` }
      }
    }

    return {
      query: data.query,
      regex: Boolean(data.regex),
      caseSensitive: Boolean(data.caseSensitive),
    }
  }

  prepareInvocation(input: SearchSlidesInput): { message: string } {
    return {
      message: `Searching slides for "${input.query}"`,
    }
  }

  async invoke(options: ToolInvocationOptions<SearchSlidesInput>): Promise<ToolResult> {
    const { input, toolCallId, slideContext } = options

    if (!slideContext) {
      return {
        toolCallId,
        content: 'Error: No slide context available',
        isError: true,
      }
    }

    // Return a request to perform the search on the frontend
    // The actual search will be done by the frontend which has access to all slides
    return {
      toolCallId,
      content: [
        {
          type: 'json',
          data: {
            action: 'searchSlides',
            query: input.query,
            regex: input.regex,
            caseSensitive: input.caseSensitive,
          },
        },
        {
          type: 'text',
          text: `Search request prepared for query: "${input.query}"`,
        },
      ],
    }
  }
}

// Register the tool
ToolRegistry.register(new SearchSlidesTool(), ToolCategory.Utility)
