/* ---------------------------------------------------------------------------------------------
 *  AI Module Entry Point
 *  Exports all AI-related functionality
 *-------------------------------------------------------------------------------------------- */

// API Client
export { AIClient, createAIClient } from './client'

export type { CancellationToken, ChatRequestOptions, ChatRequestResult } from './client'

// Endpoint management
export { AIEndpointManager, getEndpointManager, setupProvider } from './endpoint'
// Stream processing
export { processStreamingResponse, splitSSEChunk, SSEProcessor } from './stream'

// Types
export * from './types'
