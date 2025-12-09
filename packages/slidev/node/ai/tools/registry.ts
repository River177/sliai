/* ---------------------------------------------------------------------------------------------
 *  AI Tool Registry for Slidev
 *  Manages tool registration and lookup
 *-------------------------------------------------------------------------------------------- */

import type { ITool, ToolCategory, ToolDefinition, ToolName, ToolRegistryEntry } from './types'

/**
 * Tool registry singleton
 */
class ToolRegistryImpl {
  private readonly _tools = new Map<string, ToolRegistryEntry>()

  /**
   * Register a tool
   */
  register(tool: ITool, category: ToolCategory, enabled = true): void {
    this._tools.set(tool.name, { tool, category, enabled })
  }

  /**
   * Unregister a tool
   */
  unregister(name: string): boolean {
    return this._tools.delete(name)
  }

  /**
   * Get a tool by name
   */
  get(name: string): ITool | undefined {
    return this._tools.get(name)?.tool
  }

  /**
   * Get tool entry by name
   */
  getEntry(name: string): ToolRegistryEntry | undefined {
    return this._tools.get(name)
  }

  /**
   * Check if a tool exists
   */
  has(name: string): boolean {
    return this._tools.has(name)
  }

  /**
   * Get all registered tools
   */
  getAll(): ITool[] {
    return Array.from(this._tools.values()).map(entry => entry.tool)
  }

  /**
   * Get all enabled tools
   */
  getEnabled(): ITool[] {
    return Array.from(this._tools.values())
      .filter(entry => entry.enabled)
      .map(entry => entry.tool)
  }

  /**
   * Get tools by category
   */
  getByCategory(category: ToolCategory): ITool[] {
    return Array.from(this._tools.values())
      .filter(entry => entry.category === category)
      .map(entry => entry.tool)
  }

  /**
   * Get all tool definitions for AI model
   */
  getDefinitions(): ToolDefinition[] {
    return this.getEnabled().map(tool => tool.definition)
  }

  /**
   * Enable a tool
   */
  enable(name: string): boolean {
    const entry = this._tools.get(name)
    if (entry) {
      entry.enabled = true
      return true
    }
    return false
  }

  /**
   * Disable a tool
   */
  disable(name: string): boolean {
    const entry = this._tools.get(name)
    if (entry) {
      entry.enabled = false
      return true
    }
    return false
  }

  /**
   * Clear all tools
   */
  clear(): void {
    this._tools.clear()
  }

  /**
   * Get tool count
   */
  get size(): number {
    return this._tools.size
  }
}

/**
 * Global tool registry instance
 */
export const ToolRegistry = new ToolRegistryImpl()

/**
 * Decorator to register a tool class
 */
export function RegisterTool(_category: ToolCategory) {
  return function <T extends new (...args: unknown[]) => ITool>(constructor: T) {
    // Will be instantiated and registered during initialization
    // Metadata storage would require reflect-metadata polyfill
    return constructor
  }
}

/**
 * Helper to create tool definition
 */
export function defineToolDefinition(
  name: ToolName | string,
  description: string,
  properties: ToolDefinition['inputSchema']['properties'],
  required?: string[],
  tags?: string[],
): ToolDefinition {
  return {
    name,
    description,
    inputSchema: {
      type: 'object',
      properties,
      required,
    },
    tags,
  }
}
