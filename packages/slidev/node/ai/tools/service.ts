/* ---------------------------------------------------------------------------------------------
 *  AI Tool Service for Slidev
 *  Handles tool invocation and validation
 *-------------------------------------------------------------------------------------------- */

import type {
  ITool,
  SlideToolContext,
  ToolCall,
  ToolDefinition,
  ToolExecutionResult,
  ToolResult,
} from './types'
import { ToolRegistry } from './registry'

/**
 * Tool service for managing and invoking tools
 */
export class ToolService {
  private _context: SlideToolContext | undefined

  /**
   * Set the current slide context
   */
  setContext(context: SlideToolContext): void {
    this._context = context
  }

  /**
   * Get the current slide context
   */
  getContext(): SlideToolContext | undefined {
    return this._context
  }

  /**
   * Get all available tool definitions
   */
  getToolDefinitions(): ToolDefinition[] {
    return ToolRegistry.getDefinitions()
  }

  /**
   * Get a specific tool
   */
  getTool(name: string): ITool | undefined {
    return ToolRegistry.get(name)
  }

  /**
   * Check if a tool exists
   */
  hasTool(name: string): boolean {
    return ToolRegistry.has(name)
  }

  /**
   * Validate tool input
   */
  validateToolInput(name: string, input: unknown): { valid: true, parsedInput: unknown } | { valid: false, error: string } {
    const tool = ToolRegistry.get(name)
    if (!tool) {
      return { valid: false, error: `Tool "${name}" not found` }
    }

    // Parse input if it's a string
    let parsedInput: unknown
    if (typeof input === 'string') {
      try {
        parsedInput = JSON.parse(input)
      }
      catch {
        return { valid: false, error: `Invalid JSON input: ${input}` }
      }
    }
    else {
      parsedInput = input
    }

    // Use tool's custom validation if available
    if (tool.validateInput) {
      const result = tool.validateInput(parsedInput)
      if (result && typeof result === 'object' && 'error' in result) {
        return { valid: false, error: (result as { error: string }).error }
      }
      return { valid: true, parsedInput: result }
    }

    // Basic schema validation
    const schema = tool.definition.inputSchema
    if (schema.required) {
      for (const requiredProp of schema.required) {
        if (!(parsedInput as Record<string, unknown>)?.[requiredProp]) {
          return { valid: false, error: `Missing required property: ${requiredProp}` }
        }
      }
    }

    return { valid: true, parsedInput }
  }

  /**
   * Invoke a tool by name
   */
  async invokeTool(toolCall: ToolCall): Promise<ToolExecutionResult> {
    const tool = ToolRegistry.get(toolCall.name)
    if (!tool) {
      return {
        success: false,
        error: `Tool "${toolCall.name}" not found`,
      }
    }

    // Validate input
    const validation = this.validateToolInput(toolCall.name, toolCall.arguments)
    if (!validation.valid) {
      return {
        success: false,
        error: validation.error,
      }
    }

    try {
      const result = await tool.invoke({
        input: validation.parsedInput,
        toolCallId: toolCall.id,
        slideContext: this._context,
      })

      return { success: true, result }
    }
    catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * Invoke multiple tools in sequence
   */
  async invokeTools(toolCalls: ToolCall[]): Promise<ToolResult[]> {
    const results: ToolResult[] = []

    for (const toolCall of toolCalls) {
      const execution = await this.invokeTool(toolCall)

      if (execution.success) {
        results.push(execution.result)
      }
      else {
        results.push({
          toolCallId: toolCall.id,
          content: `Error: ${execution.error}`,
          isError: true,
        })
      }
    }

    return results
  }

  /**
   * Format tool results for AI model
   */
  formatToolResultsForModel(results: ToolResult[]): Array<{ role: 'tool', tool_call_id: string, content: string }> {
    return results.map((result) => {
      let content: string
      if (typeof result.content === 'string') {
        content = result.content
      }
      else {
        content = result.content.map((part) => {
          switch (part.type) {
            case 'text':
              return part.text
            case 'code':
              return `\`\`\`${part.language || ''}\n${part.code}\n\`\`\``
            case 'markdown':
              return part.markdown
            case 'json':
              return JSON.stringify(part.data, null, 2)
            default:
              return ''
          }
        }).join('\n')
      }

      return {
        role: 'tool' as const,
        tool_call_id: result.toolCallId,
        content,
      }
    })
  }
}

/**
 * Global tool service instance
 */
let toolServiceInstance: ToolService | undefined

/**
 * Get the global tool service instance
 */
export function getToolService(): ToolService {
  if (!toolServiceInstance) {
    toolServiceInstance = new ToolService()
  }
  return toolServiceInstance
}
