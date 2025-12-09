/* ---------------------------------------------------------------------------------------------
 *  AI Endpoint Manager
 *  Manages different AI providers and their configurations
 *-------------------------------------------------------------------------------------------- */

import type { ChatRequestOptions, ChatRequestResult } from './client'
import type {
  AIModelInfo,
  AIProvider,
  AIProviderConfig,
  ChatMessage,
  FetchCanceledResponse,
  FetchFailedResponse,
  StreamCallback,
} from './types'
import { AIClient } from './client'
import { DEFAULT_PROVIDERS, FetchResponseKind } from './types'

/**
 * Endpoint manager for handling multiple AI providers
 */
export class AIEndpointManager {
  private providers: Map<string, AIProviderConfig> = new Map()
  private clients: Map<string, AIClient> = new Map()
  private activeProviderId: string | null = null

  constructor() {
    // Initialize with default providers (without API keys)
    for (const [id, config] of Object.entries(DEFAULT_PROVIDERS)) {
      this.providers.set(id, {
        ...config,
        apiKey: '',
        models: config.models || [],
      } as AIProviderConfig)
    }
  }

  /**
   * Register or update a provider configuration
   */
  registerProvider(config: AIProviderConfig): void {
    this.providers.set(config.id, config)

    // Update or create client
    if (this.clients.has(config.id)) {
      this.clients.get(config.id)!.updateConfig(config)
    }
    else {
      this.clients.set(config.id, new AIClient(config))
    }
  }

  /**
   * Remove a provider
   */
  removeProvider(providerId: string): boolean {
    this.clients.delete(providerId)
    return this.providers.delete(providerId)
  }

  /**
   * Get all registered providers
   */
  getProviders(): AIProviderConfig[] {
    return Array.from(this.providers.values())
  }

  /**
   * Get a specific provider configuration
   */
  getProvider(providerId: string): AIProviderConfig | undefined {
    return this.providers.get(providerId)
  }

  /**
   * Set the active provider
   */
  setActiveProvider(providerId: string): boolean {
    if (!this.providers.has(providerId))
      return false

    this.activeProviderId = providerId
    return true
  }

  /**
   * Get the active provider
   */
  getActiveProvider(): AIProviderConfig | undefined {
    if (!this.activeProviderId)
      return undefined
    return this.providers.get(this.activeProviderId)
  }

  /**
   * Get the active client
   */
  private getActiveClient(): AIClient | undefined {
    if (!this.activeProviderId)
      return undefined

    if (!this.clients.has(this.activeProviderId)) {
      const config = this.providers.get(this.activeProviderId)
      if (config) {
        this.clients.set(this.activeProviderId, new AIClient(config))
      }
    }

    return this.clients.get(this.activeProviderId)
  }

  /**
   * Get available models for a provider
   */
  getModels(providerId?: string): AIModelInfo[] {
    const id = providerId || this.activeProviderId
    if (!id)
      return []

    const provider = this.providers.get(id)
    return provider?.models || []
  }

  /**
   * Configure a provider with API key and optional settings
   */
  configureProvider(
    providerId: string,
    apiKey: string,
    options?: {
      apiEndpoint?: string
      defaultModel?: string
      headers?: Record<string, string>
    },
  ): void {
    const existing = this.providers.get(providerId)
    if (!existing)
      throw new Error(`Provider ${providerId} not found`)

    const updated: AIProviderConfig = {
      ...existing,
      apiKey,
      ...(options?.apiEndpoint && { apiEndpoint: options.apiEndpoint }),
      ...(options?.defaultModel && { defaultModel: options.defaultModel }),
      ...(options?.headers && { headers: { ...existing.headers, ...options.headers } }),
    }

    this.registerProvider(updated)
  }

  /**
   * Create a custom provider
   */
  createCustomProvider(config: {
    name: string
    apiEndpoint: string
    apiKey: string
    defaultModel: string
    models?: AIModelInfo[]
    headers?: Record<string, string>
  }): string {
    const id = `custom-${Date.now()}`

    const providerConfig: AIProviderConfig = {
      id,
      name: config.name,
      apiEndpoint: config.apiEndpoint,
      apiKey: config.apiKey,
      defaultModel: config.defaultModel,
      models: config.models || [
        { id: config.defaultModel, name: config.defaultModel },
      ],
      headers: config.headers,
    }

    this.registerProvider(providerConfig)
    return id
  }

  /**
   * Make a chat request using the active provider
   */
  async chat(
    messages: ChatMessage[],
    options?: Partial<ChatRequestOptions>,
  ): Promise<ChatRequestResult | FetchFailedResponse | FetchCanceledResponse> {
    const client = this.getActiveClient()
    if (!client) {
      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: 'No active AI provider configured',
      }
    }

    const provider = this.getActiveProvider()
    if (!provider?.apiKey) {
      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: 'API key not configured for active provider',
      }
    }

    return client.chat({
      messages,
      ...options,
    })
  }

  /**
   * Make a streaming chat request using the active provider
   */
  async chatStream(
    messages: ChatMessage[],
    onDelta: StreamCallback,
    options?: Partial<ChatRequestOptions>,
  ): Promise<ChatRequestResult | FetchFailedResponse | FetchCanceledResponse> {
    const client = this.getActiveClient()
    if (!client) {
      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: 'No active AI provider configured',
      }
    }

    const provider = this.getActiveProvider()
    if (!provider?.apiKey) {
      return {
        type: FetchResponseKind.Failed,
        status: 0,
        error: 'API key not configured for active provider',
      }
    }

    return client.chatStream({
      messages,
      onDelta,
      ...options,
    })
  }

  /**
   * Create an async generator for streaming responses
   */
  chatStreamGenerator(
    messages: ChatMessage[],
    options?: Partial<ChatRequestOptions>,
  ) {
    const client = this.getActiveClient()
    if (!client) {
      throw new Error('No active AI provider configured')
    }

    const provider = this.getActiveProvider()
    if (!provider?.apiKey) {
      throw new Error('API key not configured for active provider')
    }

    return client.chatStreamGenerator({
      messages,
      ...options,
    })
  }
}

/**
 * Singleton instance of the endpoint manager
 */
let endpointManagerInstance: AIEndpointManager | null = null

/**
 * Get the global endpoint manager instance
 */
export function getEndpointManager(): AIEndpointManager {
  if (!endpointManagerInstance) {
    endpointManagerInstance = new AIEndpointManager()
  }
  return endpointManagerInstance
}

/**
 * Quick setup for a provider
 */
export function setupProvider(
  provider: AIProvider | string,
  apiKey: string,
  options?: {
    apiEndpoint?: string
    defaultModel?: string
  },
): AIEndpointManager {
  const manager = getEndpointManager()
  manager.configureProvider(provider, apiKey, options)
  manager.setActiveProvider(provider)
  return manager
}
