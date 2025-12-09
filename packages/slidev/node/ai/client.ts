/* ---------------------------------------------------------------------------------------------
 *  AI API Client Service
 *  Inspired by vscode-copilot-chat networking layer
 *-------------------------------------------------------------------------------------------- */

import type {
  AIProviderConfig,
  APIError,
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatMessage,
  FetchCanceledResponse,
  FetchFailedResponse,
  StreamCallback,
  StreamDelta,
  ToolDefinition,
} from './types'
import { processStreamingResponse, SSEProcessor } from './stream'
import { FetchResponseKind } from './types'

/**
 * Request timeout in milliseconds
 */
const REQUEST_TIMEOUT_MS = 60 * 1000 // 60 seconds

/**
 * Abort controller wrapper for request cancellation
 */
export interface CancellationToken {
  isCancellationRequested: boolean
  onCancellationRequested: (callback: () => void) => void
}

/**
 * Options for making a chat request
 */
export interface ChatRequestOptions {
  messages: ChatMessage[]
  model?: string
  temperature?: number
  maxTokens?: number
  stream?: boolean
  tools?: ToolDefinition[]
  toolChoice?: ChatCompletionRequest['tool_choice']
  stop?: string | string[]
  onDelta?: StreamCallback
  signal?: AbortSignal
}

/**
 * Result of a successful chat request
 */
export interface ChatRequestResult {
  type: FetchResponseKind.Success
  text: string
  toolCalls?: ChatCompletionRequest['tools']
  usage?: ChatCompletionResponse['usage']
  model: string
  finishReason: string | null
}

/**
 * AI API Client for making requests to various AI providers
 */
export class AIClient {
  private config: AIProviderConfig

  constructor(config: AIProviderConfig) {
    this.config = config
  }

  /**
   * Update client configuration
   */
  updateConfig(config: Partial<AIProviderConfig>): void {
    this.config = { ...this.config, ...config }
  }

  /**
   * Get current configuration
   */
  getConfig(): AIProviderConfig {
    return { ...this.config }
  }

  /**
   * Build request headers
   */
  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.config.apiKey}`,
      ...this.config.headers,
    }

    return headers
  }

  /**
   * Build request body
   */
  private buildRequestBody(options: ChatRequestOptions): ChatCompletionRequest {
    const body: ChatCompletionRequest = {
      model: options.model || this.config.defaultModel,
      messages: options.messages,
      stream: options.stream ?? true,
    }

    if (options.temperature !== undefined)
      body.temperature = options.temperature

    if (options.maxTokens !== undefined)
      body.max_tokens = options.maxTokens

    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools
      body.tool_choice = options.toolChoice ?? 'auto'
    }

    if (options.stop)
      body.stop = options.stop

    return body
  }

  /**
   * Make a streaming chat request
   */
  async chatStream(
    options: ChatRequestOptions,
  ): Promise<ChatRequestResult | FetchFailedResponse | FetchCanceledResponse> {
    const headers = this.buildHeaders()
    const body = this.buildRequestBody({ ...options, stream: true })

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    // Link external signal if provided
    if (options.signal) {
      options.signal.addEventListener('abort', () => controller.abort())
    }

    try {
      const response = await fetch(this.config.apiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        const errorText = await response.text()
        let error: APIError | string
        try {
          error = JSON.parse(errorText) as APIError
        }
        catch {
          error = errorText
        }

        return {
          type: FetchResponseKind.Failed,
          status: response.status,
          error,
        }
      }

      // Process streaming response
      const processor = new SSEProcessor(options.onDelta)

      if (response.body) {
        const reader = response.body.getReader()
        const decoder = new TextDecoder()

        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done)
              break

            const chunk = decoder.decode(value, { stream: true })
            await processor.processChunk(chunk)
          }
        }
        finally {
          reader.releaseLock()
        }
      }

      const result = processor.finalize()

      return {
        type: FetchResponseKind.Success,
        text: result.text,
        usage: result.usage,
        model: result.model || body.model,
        finishReason: result.finishReason,
      }
    }
    catch (error) {
      clearTimeout(timeoutId)

      if (error instanceof Error && error.name === 'AbortError') {
        return {
          type: FetchResponseKind.Canceled,
          reason: 'Request was canceled',
        }
      }

      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * Make a non-streaming chat request
   */
  async chat(
    options: ChatRequestOptions,
  ): Promise<ChatRequestResult | FetchFailedResponse | FetchCanceledResponse> {
    const headers = this.buildHeaders()
    const body = this.buildRequestBody({ ...options, stream: false })

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    if (options.signal) {
      options.signal.addEventListener('abort', () => controller.abort())
    }

    try {
      const response = await fetch(this.config.apiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        const errorText = await response.text()
        let error: APIError | string
        try {
          error = JSON.parse(errorText) as APIError
        }
        catch {
          error = errorText
        }

        return {
          type: FetchResponseKind.Failed,
          status: response.status,
          error,
        }
      }

      const data: ChatCompletionResponse = await response.json()

      const choice = data.choices[0]
      const text = typeof choice?.message?.content === 'string'
        ? choice.message.content
        : ''

      return {
        type: FetchResponseKind.Success,
        text,
        usage: data.usage,
        model: data.model,
        finishReason: choice?.finish_reason ?? null,
      }
    }
    catch (error) {
      clearTimeout(timeoutId)

      if (error instanceof Error && error.name === 'AbortError') {
        return {
          type: FetchResponseKind.Canceled,
          reason: 'Request was canceled',
        }
      }

      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  /**
   * Create an async generator for streaming responses
   */
  async* chatStreamGenerator(
    options: ChatRequestOptions,
  ): AsyncGenerator<StreamDelta, ChatRequestResult | FetchFailedResponse | FetchCanceledResponse> {
    const headers = this.buildHeaders()
    const body = this.buildRequestBody({ ...options, stream: true })

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

    if (options.signal) {
      options.signal.addEventListener('abort', () => controller.abort())
    }

    try {
      const response = await fetch(this.config.apiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        const errorText = await response.text()
        let error: APIError | string
        try {
          error = JSON.parse(errorText) as APIError
        }
        catch {
          error = errorText
        }

        return {
          type: FetchResponseKind.Failed,
          status: response.status,
          error,
        }
      }

      let fullText = ''
      const model = body.model
      let finishReason: string | null = null

      for await (const delta of processStreamingResponse(response)) {
        fullText += delta.text
        if (delta.finishReason)
          finishReason = delta.finishReason
        yield delta
      }

      return {
        type: FetchResponseKind.Success,
        text: fullText,
        model,
        finishReason,
      }
    }
    catch (error) {
      clearTimeout(timeoutId)

      if (error instanceof Error && error.name === 'AbortError') {
        return {
          type: FetchResponseKind.Canceled,
          reason: 'Request was canceled',
        }
      }

      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
}

/**
 * Create an AI client with the given configuration
 */
export function createAIClient(config: AIProviderConfig): AIClient {
  return new AIClient(config)
}
