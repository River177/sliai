/* ---------------------------------------------------------------------------------------------
 *  AI Module Entry Point
 *  Exports all AI-related functionality using direct DeepSeek API integration
 *-------------------------------------------------------------------------------------------- */

// Legacy exports for backward compatibility
export { AIClient, createAIClient } from './client'

export type { CancellationToken, ChatRequestOptions, ChatRequestResult } from './client'

export { AIEndpointManager, getEndpointManager, setupProvider } from './endpoint'
// AI SDK Integration (Direct API calls)
export {
  createDeepSeekTools,
  createToolExecutors,
  streamChat,
  toChatMessages,
} from './sdk'
export type {
  AIProviderConfig,
  AIProviderType,
  ChatMessage,
  ChatOptions,
  DeepSeekTool,
  SlideContext,
  StreamEvent,
  ToolAction,
  ToolActionResult,
  ToolCallEvent,
  ToolExecutor,
} from './sdk'
export { processStreamingResponse, splitSSEChunk, SSEProcessor } from './stream'

// Tools (legacy)
export * from './tools'

export {
  AIProvider,
  ChatRole,
  DEFAULT_PROVIDERS,
  FetchResponseKind,
} from './types'

export type {
  AIModelInfo,
  ToolCall as AIToolCall,
  ToolDefinition as AIToolDefinition,
  APIUsage,
  ChatCompletionChunk,
  ChatCompletionResponse,
  ChatContentPart,
  FetchCanceledResponse,
  FetchFailedResponse,
  AIProviderConfig as LegacyAIProviderConfig,
  ChatMessage as LegacyChatMessage,
  StreamCallback,
  StreamDelta,
} from './types'
