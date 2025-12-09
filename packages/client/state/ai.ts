/* ---------------------------------------------------------------------------------------------
 *  AI State Management for Slidev Client
 *  Manages AI configuration, messages, and UI state
 *-------------------------------------------------------------------------------------------- */

import { useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef } from 'vue'

/**
 * AI Provider types
 */
export enum AIProvider {
  OpenAI = 'openai',
  DeepSeek = 'deepseek',
  Anthropic = 'anthropic',
  Google = 'google',
  Azure = 'azure',
  Custom = 'custom',
}

/**
 * Model information
 */
export interface AIModelInfo {
  id: string
  name: string
}

/**
 * AI API configuration
 */
export interface AIConfig {
  provider: AIProvider | string
  apiKey: string
  apiEndpoint: string
  model: string
  temperature?: number
  maxTokens?: number
}

/**
 * Default provider configurations
 */
export const DEFAULT_ENDPOINTS: Record<string, string> = {
  [AIProvider.OpenAI]: 'https://api.openai.com/v1/chat/completions',
  [AIProvider.DeepSeek]: 'https://api.deepseek.com/chat/completions',
  [AIProvider.Anthropic]: 'https://api.anthropic.com/v1/messages',
  [AIProvider.Google]: 'https://generativelanguage.googleapis.com/v1beta/models',
}

/**
 * Default models for each provider
 */
export const DEFAULT_MODELS: Record<string, AIModelInfo[]> = {
  [AIProvider.OpenAI]: [
    { id: 'gpt-4o', name: 'GPT-4o' },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
    { id: 'gpt-4-turbo', name: 'GPT-4 Turbo' },
    { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo' },
  ],
  [AIProvider.DeepSeek]: [
    { id: 'deepseek-chat', name: 'DeepSeek Chat' },
    { id: 'deepseek-coder', name: 'DeepSeek Coder' },
  ],
  [AIProvider.Anthropic]: [
    { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
    { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
  ],
  [AIProvider.Google]: [
    { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
    { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
  ],
}

/**
 * Stored AI configuration
 */
export const aiConfig = useLocalStorage<AIConfig>('slidev-ai-config', {
  provider: AIProvider.OpenAI,
  apiKey: '',
  apiEndpoint: DEFAULT_ENDPOINTS[AIProvider.OpenAI],
  model: 'gpt-4o-mini',
  temperature: 0.7,
  maxTokens: 4096,
})

/**
 * Available models for current provider
 */
export const availableModels = computed(() => {
  return DEFAULT_MODELS[aiConfig.value.provider] || []
})

/**
 * AI chat message
 */
export interface AIMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
}

/**
 * Current conversation messages
 */
export const aiMessages = ref<AIMessage[]>([])

/**
 * AI loading state
 */
export const aiLoading = ref(false)

/**
 * AI panel height ratio (0-1)
 */
export const aiPanelRatio = useLocalStorage('slidev-ai-panel-ratio', 0.4)

/**
 * Show AI configuration dialog
 */
export const showAIConfigDialog = ref(false)

/**
 * Current streaming response text
 */
export const streamingResponse = shallowRef<string>('')

/**
 * Generate unique message ID
 */
function generateMessageId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/**
 * Add a user message
 */
export function addUserMessage(content: string): AIMessage {
  const message: AIMessage = {
    id: generateMessageId(),
    role: 'user',
    content,
    timestamp: Date.now(),
  }
  aiMessages.value.push(message)
  return message
}

/**
 * Add an assistant message
 */
export function addAssistantMessage(content: string): AIMessage {
  const message: AIMessage = {
    id: generateMessageId(),
    role: 'assistant',
    content,
    timestamp: Date.now(),
  }
  aiMessages.value.push(message)
  return message
}

/**
 * Update the last assistant message
 */
export function updateLastAssistantMessage(content: string): void {
  const lastMessage = aiMessages.value[aiMessages.value.length - 1]
  if (lastMessage && lastMessage.role === 'assistant') {
    lastMessage.content = content
  }
}

/**
 * Clear all messages
 */
export function clearAIMessages(): void {
  aiMessages.value = []
  streamingResponse.value = ''
}

/**
 * Update provider and reset endpoint/model
 */
export function setProvider(provider: AIProvider | string): void {
  aiConfig.value.provider = provider
  aiConfig.value.apiEndpoint = DEFAULT_ENDPOINTS[provider] || ''
  const models = DEFAULT_MODELS[provider]
  if (models && models.length > 0) {
    aiConfig.value.model = models[0].id
  }
}

/**
 * Check if AI is configured
 */
export const isAIConfigured = computed(() => {
  return !!aiConfig.value.apiKey && !!aiConfig.value.apiEndpoint
})
