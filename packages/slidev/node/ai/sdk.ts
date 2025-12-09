/* ---------------------------------------------------------------------------------------------
 *  AI SDK Integration for Slidev
 *  Direct DeepSeek API integration with OpenAI-compatible format
 *-------------------------------------------------------------------------------------------- */

/**
 * Supported AI providers
 */
export type AIProviderType = 'openai' | 'deepseek' | 'anthropic' | 'custom'

/**
 * Provider configuration
 */
export interface AIProviderConfig {
  provider: AIProviderType
  apiKey: string
  baseURL?: string
  model?: string
}

/**
 * Slide context for tools
 */
export interface SlideContext {
  currentSlideNo: number
  totalSlides: number
  currentSlideContent?: string
  currentSlideFrontmatter?: string
  allSlidesContent?: string
  projectRoot?: string
  slidesFilePath?: string
}

/**
 * Tool call event for streaming
 */
export interface ToolCallEvent {
  type: 'tool-call-start' | 'tool-call-result'
  toolCallId: string
  toolName: string
  args?: Record<string, unknown>
  result?: unknown
  error?: string
}

/**
 * Stream event types
 */
export type StreamEvent
  = | { type: 'text-delta', textDelta: string }
    | { type: 'tool-call', toolCall: ToolCallEvent }
    | { type: 'step-finish', stepType: string, toolCalls?: Array<{ toolCallId: string, toolName: string, args: unknown }> }
    | { type: 'finish', text: string, finishReason: string }
    | { type: 'error', error: string }

/**
 * DeepSeek tool definition format (OpenAI-compatible)
 */
export interface DeepSeekTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: {
      type: 'object'
      properties: Record<string, {
        type: string
        description?: string
        enum?: string[]
      }>
      required: string[]
      additionalProperties: false
    }
  }
}

/**
 * Chat message format
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: {
      name: string
      arguments: string
    }
  }>
  tool_call_id?: string
}

/**
 * Normalize base URL - remove trailing path like /chat/completions
 */
function normalizeBaseURL(url: string): string {
  const normalized = url
    .replace(/\/chat\/completions\/?$/, '')
    .replace(/\/v1\/?$/, '')
    .replace(/\/$/, '')
  console.log('[AI SDK] Normalized URL:', url, '->', normalized)
  return normalized
}

/**
 * Get API endpoint for provider
 */
function getAPIEndpoint(config: AIProviderConfig): string {
  const { provider, baseURL } = config
  const normalizedURL = baseURL ? normalizeBaseURL(baseURL) : undefined

  switch (provider) {
    case 'openai':
      return `${normalizedURL || 'https://api.openai.com'}/v1/chat/completions`
    case 'deepseek':
      return `${normalizedURL || 'https://api.deepseek.com'}/chat/completions`
    case 'anthropic':
      return `${normalizedURL || 'https://api.anthropic.com'}/v1/chat/completions`
    case 'custom':
    default:
      return `${normalizedURL || 'https://api.openai.com'}/v1/chat/completions`
  }
}

/**
 * Get default model for provider
 */
function getDefaultModel(provider: AIProviderType): string {
  switch (provider) {
    case 'openai':
      return 'gpt-4o'
    case 'deepseek':
      return 'deepseek-chat'
    case 'anthropic':
      return 'claude-3-5-sonnet-20241022'
    default:
      return 'gpt-4o'
  }
}

/**
 * Tool executor function type
 */
export type ToolExecutor = (args: Record<string, unknown>) => Promise<Record<string, unknown>>

/**
 * Create DeepSeek-compatible tool definitions
 */
export function createDeepSeekTools(): DeepSeekTool[] {
  return [
    {
      type: 'function',
      function: {
        name: 'get_slide_content',
        description: 'Get the markdown content of a specific slide. Use this to read slide content before making modifications.',
        parameters: {
          type: 'object',
          properties: {
            slideNumber: { type: 'integer', description: 'The slide number to read (1-indexed). Use 0 for current slide.' },
            includeFrontmatter: { type: 'boolean', description: 'Whether to include the slide frontmatter.' },
          },
          required: ['slideNumber', 'includeFrontmatter'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'update_slide_content',
        description: 'Update the content of a specific slide. Use this to modify slide text, add elements, or completely replace the slide content.',
        parameters: {
          type: 'object',
          properties: {
            slideNumber: { type: 'integer', description: 'The slide number to update (1-indexed)' },
            content: { type: 'string', description: 'The new markdown content for the slide' },
            mode: { type: 'string', description: 'How to apply the content: replace, append, or prepend', enum: ['replace', 'append', 'prepend'] },
          },
          required: ['slideNumber', 'content', 'mode'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'insert_slide',
        description: 'Insert a new slide at a specific position. Use this to add new slides to the presentation.',
        parameters: {
          type: 'object',
          properties: {
            position: { type: 'integer', description: 'Position to insert the slide (1-indexed). Use 0 or -1 to append at the end.' },
            content: { type: 'string', description: 'The markdown content for the new slide' },
            layout: { type: 'string', description: 'Layout name for the slide (e.g., "default", "cover", "center", "two-cols")' },
          },
          required: ['position', 'content', 'layout'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_slide',
        description: 'Delete a slide from the presentation.',
        parameters: {
          type: 'object',
          properties: {
            slideNumber: { type: 'integer', description: 'The slide number to delete (1-indexed)' },
          },
          required: ['slideNumber'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'get_project_info',
        description: 'Get information about the Slidev presentation project, including slide count and configuration.',
        parameters: {
          type: 'object',
          properties: {
            includeSlides: { type: 'boolean', description: 'Whether to include slides info' },
            includeConfig: { type: 'boolean', description: 'Whether to include config info' },
          },
          required: ['includeSlides', 'includeConfig'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_slides',
        description: 'Search for content across all slides in the presentation. Returns matching slides with their content.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'The search query (text or regex pattern)' },
            useRegex: { type: 'boolean', description: 'Whether to treat the query as a regular expression' },
            caseSensitive: { type: 'boolean', description: 'Whether the search should be case sensitive' },
          },
          required: ['query', 'useRegex', 'caseSensitive'],
          additionalProperties: false,
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'navigate_to_slide',
        description: 'Navigate to a specific slide in the presentation.',
        parameters: {
          type: 'object',
          properties: {
            slideNumber: { type: 'integer', description: 'The slide number to navigate to (1-indexed)' },
          },
          required: ['slideNumber'],
          additionalProperties: false,
        },
      },
    },
  ]
}

/**
 * Create tool executors for handling tool calls
 */
export function createToolExecutors(
  context: SlideContext,
  onToolAction?: (action: ToolAction) => Promise<ToolActionResult>,
): Record<string, ToolExecutor> {
  return {
    get_slide_content: async (args) => {
      const slideNumber = args.slideNumber as number
      const includeFrontmatter = args.includeFrontmatter as boolean
      const targetSlide = slideNumber === 0 ? context.currentSlideNo : slideNumber

      if (targetSlide > context.totalSlides) {
        return { error: `Slide ${targetSlide} does not exist. Total slides: ${context.totalSlides}` }
      }

      if (targetSlide === context.currentSlideNo) {
        let content = ''
        if (includeFrontmatter && context.currentSlideFrontmatter) {
          content = `---\n${context.currentSlideFrontmatter}\n---\n\n`
        }
        content += context.currentSlideContent || ''
        return { slideNumber: targetSlide, content }
      }

      if (onToolAction) {
        return await onToolAction({
          type: 'getSlideContent',
          slideNumber: targetSlide,
          includeFrontmatter,
        })
      }

      return { error: 'Cannot fetch slide content' }
    },

    update_slide_content: async (args) => {
      const slideNumber = args.slideNumber as number
      const content = args.content as string
      const mode = args.mode as string

      if (slideNumber > context.totalSlides) {
        return { error: `Slide ${slideNumber} does not exist. Total slides: ${context.totalSlides}` }
      }

      if (onToolAction) {
        return await onToolAction({
          type: 'updateSlideContent',
          slideNumber,
          content,
          mode,
        })
      }

      return {
        success: true,
        message: `Prepared to update slide ${slideNumber} (${mode} mode)`,
        action: { type: 'updateSlideContent', slideNumber, content, mode },
      }
    },

    insert_slide: async (args) => {
      const position = args.position as number
      const content = args.content as string
      const layout = args.layout as string

      let targetPosition = position
      if (position <= 0 || position > context.totalSlides + 1) {
        targetPosition = context.totalSlides + 1
      }

      let slideContent = content
      if (layout && !content.startsWith('---')) {
        slideContent = `---\nlayout: ${layout}\n---\n\n${content}`
      }

      if (onToolAction) {
        return await onToolAction({
          type: 'insertSlide',
          position: targetPosition,
          content: slideContent,
          layout,
        })
      }

      return {
        success: true,
        message: `Prepared to insert new slide at position ${targetPosition}`,
        action: { type: 'insertSlide', position: targetPosition, content: slideContent, layout },
      }
    },

    delete_slide: async (args) => {
      const slideNumber = args.slideNumber as number

      if (slideNumber > context.totalSlides || slideNumber < 1) {
        return { error: `Slide ${slideNumber} does not exist. Total slides: ${context.totalSlides}` }
      }

      if (onToolAction) {
        return await onToolAction({
          type: 'deleteSlide',
          slideNumber,
        })
      }

      return {
        success: true,
        message: `Prepared to delete slide ${slideNumber}`,
        action: { type: 'deleteSlide', slideNumber },
      }
    },

    get_project_info: async (args) => {
      const includeSlides = args.includeSlides as boolean
      const includeConfig = args.includeConfig as boolean
      const info: Record<string, unknown> = {}

      if (includeSlides) {
        info.slides = {
          total: context.totalSlides,
          current: context.currentSlideNo,
        }
      }

      if (includeConfig) {
        info.project = {
          root: context.projectRoot,
          slidesFile: context.slidesFilePath,
        }
      }

      return info
    },

    search_slides: async (args) => {
      const query = args.query as string
      const useRegex = args.useRegex as boolean
      const caseSensitive = args.caseSensitive as boolean

      if (onToolAction) {
        return await onToolAction({
          type: 'searchSlides',
          query,
          regex: useRegex,
          caseSensitive,
        })
      }

      return {
        message: `Search request prepared for query: "${query}"`,
        action: { type: 'searchSlides', query, regex: useRegex, caseSensitive },
      }
    },

    navigate_to_slide: async (args) => {
      const slideNumber = args.slideNumber as number

      if (slideNumber > context.totalSlides || slideNumber < 1) {
        return { error: `Slide ${slideNumber} does not exist. Total slides: ${context.totalSlides}` }
      }

      if (onToolAction) {
        return await onToolAction({
          type: 'navigateToSlide',
          slideNumber,
        })
      }

      return {
        success: true,
        message: `Navigate to slide ${slideNumber}`,
        action: { type: 'navigateToSlide', slideNumber },
      }
    },
  }
}

/**
 * Tool action types
 */
export interface ToolAction {
  type: 'getSlideContent' | 'updateSlideContent' | 'insertSlide' | 'deleteSlide' | 'searchSlides' | 'navigateToSlide'
  [key: string]: unknown
}

/**
 * Tool action result
 */
export type ToolActionResult = Record<string, unknown>

/**
 * Chat request options
 */
export interface ChatOptions {
  messages: ChatMessage[]
  config: AIProviderConfig
  context: SlideContext
  onToolAction?: (action: ToolAction) => Promise<ToolActionResult>
  maxSteps?: number
  temperature?: number
  signal?: AbortSignal
}

/**
 * Build system prompt for Slidev assistant
 */
function buildSystemPrompt(context: SlideContext): string {
  return `You are an AI assistant helping to create and edit Slidev presentation slides.

Current context:
- Current slide: ${context.currentSlideNo} of ${context.totalSlides}
- Project root: ${context.projectRoot || 'unknown'}

You have access to tools that can:
1. Read slide content (get_slide_content)
2. Update slide content (update_slide_content)
3. Insert new slides (insert_slide)
4. Delete slides (delete_slide)
5. Get project information (get_project_info)
6. Search across slides (search_slides)
7. Navigate to slides (navigate_to_slide)

When the user asks you to modify slides, USE THE TOOLS to make the changes.
Do not just describe what to do - actually use the tools to perform the actions.

Slidev uses Markdown with special syntax:
- Slides are separated by \`---\`
- Frontmatter can be added at the top of each slide with \`---\\n...\\n---\`
- Common layouts: default, center, cover, two-cols, image-right, image-left
- You can use Vue components and HTML in slides
- Code blocks support syntax highlighting with language tags

Be concise and helpful. When making changes, explain what you did briefly.`
}

/**
 * Stream chat response with tool calling support using direct API calls
 */
export async function* streamChat(options: ChatOptions): AsyncGenerator<StreamEvent> {
  const {
    messages,
    config,
    context,
    onToolAction,
    maxSteps = 5,
    temperature = 0.7,
    signal,
  } = options

  const endpoint = getAPIEndpoint(config)
  const model = config.model || getDefaultModel(config.provider)
  const tools = createDeepSeekTools()
  const executors = createToolExecutors(context, onToolAction)
  const systemPrompt = buildSystemPrompt(context)

  // Build conversation messages
  const conversationMessages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...messages,
  ]

  let stepCount = 0

  try {
    console.log('[AI SDK] Starting stream, provider:', config.provider, 'endpoint:', endpoint)

    while (stepCount < maxSteps) {
      stepCount++
      console.log(`[AI SDK] Step ${stepCount}/${maxSteps}`)

      // Make API request
      const requestBody = {
        model,
        messages: conversationMessages,
        tools,
        stream: true,
        temperature,
      }

      console.log('[AI SDK] Request body:', JSON.stringify(requestBody, null, 2).slice(0, 500))

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal,
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error('[AI SDK] API error:', response.status, errorText)
        yield { type: 'error', error: `API error ${response.status}: ${errorText}` }
        return
      }

      const reader = response.body?.getReader()
      if (!reader) {
        yield { type: 'error', error: 'No response body' }
        return
      }

      const decoder = new TextDecoder()
      let buffer = ''
      let assistantContent = ''
      let toolCalls: Array<{
        id: string
        type: 'function'
        function: { name: string, arguments: string }
      }> = []
      let finishReason = ''

      // Process SSE stream
      while (true) {
        const { done, value } = await reader.read()
        if (done)
          break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.startsWith('data: '))
            continue

          const data = line.slice(6).trim()
          if (data === '[DONE]')
            continue

          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta
            const choice = parsed.choices?.[0]

            if (choice?.finish_reason) {
              finishReason = choice.finish_reason
            }

            if (delta?.content) {
              assistantContent += delta.content
              yield { type: 'text-delta', textDelta: delta.content }
            }

            // Handle tool calls
            if (delta?.tool_calls) {
              for (const tc of delta.tool_calls) {
                const index = tc.index ?? 0
                if (!toolCalls[index]) {
                  toolCalls[index] = {
                    id: tc.id || `call_${index}`,
                    type: 'function',
                    function: { name: '', arguments: '' },
                  }
                }
                if (tc.id) {
                  toolCalls[index].id = tc.id
                }
                if (tc.function?.name) {
                  toolCalls[index].function.name = tc.function.name
                }
                if (tc.function?.arguments) {
                  toolCalls[index].function.arguments += tc.function.arguments
                }
              }
            }
          }
          catch {
            // Ignore parse errors
          }
        }
      }

      // Debug log
      console.log('[AI SDK] Stream finished, finishReason:', finishReason, 'toolCalls:', toolCalls.length)

      // If no tool calls, we're done
      if (toolCalls.length === 0 || finishReason === 'stop') {
        console.log('[AI SDK] No more tool calls, finishing')
        yield { type: 'finish', text: assistantContent, finishReason: finishReason || 'stop' }
        return
      }

      console.log('[AI SDK] Executing', toolCalls.length, 'tool calls')

      // Add assistant message with tool calls
      conversationMessages.push({
        role: 'assistant',
        content: assistantContent || '',
        tool_calls: toolCalls,
      })

      // Execute tool calls
      for (const tc of toolCalls) {
        const toolName = tc.function.name
        const toolCallId = tc.id

        yield {
          type: 'tool-call',
          toolCall: {
            type: 'tool-call-start',
            toolCallId,
            toolName,
            args: JSON.parse(tc.function.arguments || '{}'),
          },
        }

        const executor = executors[toolName]
        if (!executor) {
          const errorResult = { error: `Unknown tool: ${toolName}` }
          conversationMessages.push({
            role: 'tool',
            content: JSON.stringify(errorResult),
            tool_call_id: toolCallId,
          })
          yield {
            type: 'tool-call',
            toolCall: {
              type: 'tool-call-result',
              toolCallId,
              toolName,
              result: errorResult,
              error: `Unknown tool: ${toolName}`,
            },
          }
          continue
        }

        try {
          const args = JSON.parse(tc.function.arguments || '{}')
          const result = await executor(args)

          conversationMessages.push({
            role: 'tool',
            content: JSON.stringify(result),
            tool_call_id: toolCallId,
          })

          yield {
            type: 'tool-call',
            toolCall: {
              type: 'tool-call-result',
              toolCallId,
              toolName,
              result,
            },
          }
        }
        catch (error) {
          const errorResult = { error: error instanceof Error ? error.message : String(error) }
          conversationMessages.push({
            role: 'tool',
            content: JSON.stringify(errorResult),
            tool_call_id: toolCallId,
          })
          yield {
            type: 'tool-call',
            toolCall: {
              type: 'tool-call-result',
              toolCallId,
              toolName,
              result: errorResult,
              error: errorResult.error,
            },
          }
        }
      }

      // Reset for next iteration
      toolCalls = []
    }

    // Max steps reached
    yield { type: 'finish', text: '', finishReason: 'max_steps' }
  }
  catch (error) {
    console.error('[AI SDK] Stream error:', error)
    yield {
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * Convert simple messages to ChatMessage format
 */
export function toChatMessages(messages: Array<{ role: string, content: string }>): ChatMessage[] {
  return messages.map((msg) => {
    switch (msg.role) {
      case 'user':
        return { role: 'user' as const, content: msg.content }
      case 'assistant':
        return { role: 'assistant' as const, content: msg.content }
      case 'system':
        return { role: 'system' as const, content: msg.content }
      case 'tool':
        return { role: 'tool' as const, content: msg.content }
      default:
        return { role: 'user' as const, content: msg.content }
    }
  })
}
