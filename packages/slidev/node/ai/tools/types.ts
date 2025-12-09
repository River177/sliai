/* ---------------------------------------------------------------------------------------------
 *  AI Tool Types for Slidev
 *  Inspired by vscode-copilot-chat tools architecture
 *-------------------------------------------------------------------------------------------- */

/**
 * Tool parameter schema (JSON Schema subset)
 */
export interface ToolParameterSchema {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  description?: string
  enum?: string[]
  items?: ToolParameterSchema
  properties?: Record<string, ToolParameterSchema>
  required?: string[]
  default?: unknown
}

/**
 * Tool input schema definition
 */
export interface ToolInputSchema {
  type: 'object'
  properties: Record<string, ToolParameterSchema>
  required?: string[]
}

/**
 * Tool definition for AI model
 */
export interface ToolDefinition {
  name: string
  description: string
  inputSchema: ToolInputSchema
  /** Tags for categorization */
  tags?: string[]
}

/**
 * Tool call from AI model
 */
export interface ToolCall {
  id: string
  name: string
  arguments: string | Record<string, unknown>
}

/**
 * Tool call result
 */
export interface ToolResult {
  toolCallId: string
  content: string | ToolResultContent[]
  isError?: boolean
}

/**
 * Tool result content types
 */
export type ToolResultContent
  = | { type: 'text', text: string }
    | { type: 'code', code: string, language?: string }
    | { type: 'markdown', markdown: string }
    | { type: 'json', data: unknown }

/**
 * Tool invocation options
 */
export interface ToolInvocationOptions<T = unknown> {
  input: T
  toolCallId: string
  /** Slide context */
  slideContext?: SlideToolContext
}

/**
 * Slide context for tools
 */
export interface SlideToolContext {
  /** Current slide number (1-indexed) */
  currentSlideNo: number
  /** Total slides count */
  totalSlides: number
  /** Current slide content */
  currentSlideContent?: string
  /** Current slide frontmatter */
  currentSlideFrontmatter?: string
  /** All slides raw content */
  allSlidesContent?: string
  /** Project root path */
  projectRoot?: string
  /** Slides file path */
  slidesFilePath?: string
}

/**
 * Tool execution result
 */
export type ToolExecutionResult
  = | { success: true, result: ToolResult }
    | { success: false, error: string }

/**
 * Tool handler interface
 */
export interface ITool<TInput = unknown> {
  /** Tool name */
  readonly name: string

  /** Tool definition for AI model */
  readonly definition: ToolDefinition

  /**
   * Execute the tool
   */
  invoke: (options: ToolInvocationOptions<TInput>) => Promise<ToolResult>

  /**
   * Validate input before execution (optional)
   */
  validateInput?: (input: unknown) => TInput | { error: string }

  /**
   * Prepare invocation message (optional)
   */
  prepareInvocation?: (input: TInput) => { message: string } | undefined
}

/**
 * Tool category for grouping
 */
export enum ToolCategory {
  SlideEditing = 'Slide Editing',
  SlideNavigation = 'Slide Navigation',
  ContentGeneration = 'Content Generation',
  Formatting = 'Formatting',
  Utility = 'Utility',
}

/**
 * Tool names enum
 */
export enum ToolName {
  // Slide editing tools
  UpdateSlideContent = 'update_slide_content',
  InsertSlide = 'insert_slide',
  DeleteSlide = 'delete_slide',
  MoveSlide = 'move_slide',

  // Content tools
  GetSlideContent = 'get_slide_content',
  GetAllSlides = 'get_all_slides',
  GetSlideInfo = 'get_slide_info',

  // Formatting tools
  FormatMarkdown = 'format_markdown',
  AddCodeBlock = 'add_code_block',
  AddImage = 'add_image',

  // Layout tools
  SetLayout = 'set_layout',
  SetTheme = 'set_theme',

  // Utility tools
  SearchSlides = 'search_slides',
  GetProjectInfo = 'get_project_info',
}

/**
 * Tool validation result
 */
export type ToolValidationResult<T>
  = | { valid: true, input: T }
    | { valid: false, error: string }

/**
 * Tool registry entry
 */
export interface ToolRegistryEntry {
  tool: ITool
  category: ToolCategory
  enabled: boolean
}
