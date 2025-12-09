/* ---------------------------------------------------------------------------------------------
 *  AI Module Types for Slidev
 *  Inspired by vscode-copilot-chat architecture
 *-------------------------------------------------------------------------------------------- */

/**
 * Chat message roles following OpenAI specification
 */
export enum ChatRole {
  System = 'system',
  User = 'user',
  Assistant = 'assistant',
  Tool = 'tool',
}

/**
 * A single chat message
 */
export interface ChatMessage {
  role: ChatRole | 'system' | 'user' | 'assistant' | 'tool'
  content: string | ChatContentPart[]
  name?: string
  tool_calls?: ToolCall[]
  tool_call_id?: string
}

/**
 * Content part for multimodal messages
 */
export type ChatContentPart
  = | { type: 'text', text: string }
    | { type: 'image_url', image_url: { url: string, detail?: 'auto' | 'low' | 'high' } }

/**
 * Tool call structure
 */
export interface ToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

/**
 * Tool/Function definition
 */
export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters?: Record<string, unknown>
  }
}

/**
 * Finish reasons for chat completions
 */
export enum FinishReason {
  Stop = 'stop',
  Length = 'length',
  ToolCalls = 'tool_calls',
  ContentFilter = 'content_filter',
  Error = 'error',
}

/**
 * Usage statistics for API requests
 */
export interface APIUsage {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  prompt_tokens_details?: {
    cached_tokens?: number
  }
  completion_tokens_details?: {
    reasoning_tokens?: number
  }
}

/**
 * Chat completion response choice
 */
export interface ChatCompletionChoice {
  index: number
  message: ChatMessage
  finish_reason: FinishReason | string | null
  logprobs?: unknown
}

/**
 * Full chat completion response
 */
export interface ChatCompletionResponse {
  id: string
  object: string
  created: number
  model: string
  choices: ChatCompletionChoice[]
  usage?: APIUsage
  system_fingerprint?: string
}

/**
 * Streaming chat completion chunk
 */
export interface ChatCompletionChunk {
  id: string
  object: string
  created: number
  model: string
  choices: ChatCompletionChunkChoice[]
  usage?: APIUsage
}

/**
 * Streaming chunk choice with delta
 */
export interface ChatCompletionChunkChoice {
  index: number
  delta: ChatMessageDelta
  finish_reason: FinishReason | string | null
  logprobs?: unknown
}

/**
 * Delta content in streaming response
 */
export interface ChatMessageDelta {
  role?: string
  content?: string | null
  tool_calls?: ToolCallDelta[]
}

/**
 * Tool call delta in streaming
 */
export interface ToolCallDelta {
  index: number
  id?: string
  type?: string
  function?: {
    name?: string
    arguments?: string
  }
}

/**
 * Request body for chat completions
 */
export interface ChatCompletionRequest {
  model: string
  messages: ChatMessage[]
  temperature?: number
  top_p?: number
  n?: number
  stream?: boolean
  stop?: string | string[]
  max_tokens?: number
  max_completion_tokens?: number
  presence_penalty?: number
  frequency_penalty?: number
  tools?: ToolDefinition[]
  tool_choice?: 'none' | 'auto' | 'required' | { type: 'function', function: { name: string } }
  response_format?: { type: 'text' | 'json_object' }
  seed?: number
  user?: string
}

/**
 * API error response
 */
export interface APIError {
  error: {
    message: string
    type: string
    param?: string | null
    code?: string | null
  }
}

/**
 * Response status for fetch operations
 */
export enum FetchResponseKind {
  Success = 'success',
  Failed = 'failed',
  Canceled = 'canceled',
}

/**
 * Failed response details
 */
export interface FetchFailedResponse {
  type: FetchResponseKind.Failed
  status: number
  error: APIError | string
}

/**
 * Canceled response
 */
export interface FetchCanceledResponse {
  type: FetchResponseKind.Canceled
  reason: string
}

/**
 * Request ID from response headers
 */
export interface RequestId {
  requestId: string
  completionId: string
  created: number
}

/**
 * Streaming callback delta
 */
export interface StreamDelta {
  text: string
  toolCalls?: ToolCall[]
  finishReason?: FinishReason | string | null
}

/**
 * Streaming finished callback type
 */
export type StreamCallback = (
  fullText: string,
  delta: StreamDelta,
) => void | Promise<void>

/**
 * AI Provider configuration
 */
export interface AIProviderConfig {
  id: string
  name: string
  apiEndpoint: string
  apiKey: string
  defaultModel: string
  models: AIModelInfo[]
  headers?: Record<string, string>
}

/**
 * Model information
 */
export interface AIModelInfo {
  id: string
  name: string
  contextWindow?: number
  maxOutputTokens?: number
  supportsVision?: boolean
  supportsTools?: boolean
  supportsStreaming?: boolean
}

/**
 * Supported AI providers
 */
export enum AIProvider {
  OpenAI = 'openai',
  DeepSeek = 'deepseek',
  Azure = 'azure',
  Anthropic = 'anthropic',
  Google = 'google',
  Custom = 'custom',
}

/**
 * Default provider configurations
 */
export const DEFAULT_PROVIDERS: Record<string, Partial<AIProviderConfig>> = {
  [AIProvider.OpenAI]: {
    id: AIProvider.OpenAI,
    name: 'OpenAI',
    apiEndpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o', contextWindow: 128000, maxOutputTokens: 16384, supportsVision: true, supportsTools: true },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', contextWindow: 128000, maxOutputTokens: 16384, supportsVision: true, supportsTools: true },
      { id: 'gpt-4-turbo', name: 'GPT-4 Turbo', contextWindow: 128000, maxOutputTokens: 4096, supportsVision: true, supportsTools: true },
      { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo', contextWindow: 16385, maxOutputTokens: 4096, supportsTools: true },
    ],
  },
  [AIProvider.DeepSeek]: {
    id: AIProvider.DeepSeek,
    name: 'DeepSeek',
    apiEndpoint: 'https://api.deepseek.com/chat/completions',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat', contextWindow: 64000, maxOutputTokens: 8192, supportsTools: true },
      { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', contextWindow: 64000, maxOutputTokens: 8192, supportsTools: true },
    ],
  },
  [AIProvider.Anthropic]: {
    id: AIProvider.Anthropic,
    name: 'Anthropic',
    apiEndpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-3-5-sonnet-20241022',
    models: [
      { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet', contextWindow: 200000, maxOutputTokens: 8192, supportsVision: true, supportsTools: true },
      { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', contextWindow: 200000, maxOutputTokens: 8192, supportsVision: true, supportsTools: true },
      { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus', contextWindow: 200000, maxOutputTokens: 4096, supportsVision: true, supportsTools: true },
    ],
  },
  [AIProvider.Google]: {
    id: AIProvider.Google,
    name: 'Google AI',
    apiEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    defaultModel: 'gemini-1.5-pro',
    models: [
      { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro', contextWindow: 2000000, maxOutputTokens: 8192, supportsVision: true, supportsTools: true },
      { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash', contextWindow: 1000000, maxOutputTokens: 8192, supportsVision: true, supportsTools: true },
    ],
  },
}
