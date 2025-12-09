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
 * Tool call status
 */
export enum ToolCallStatus {
  Pending = 'pending',
  Running = 'running',
  Success = 'success',
  Error = 'error',
}

/**
 * Tool call information for visualization
 */
export interface ToolCallInfo {
  id: string
  name: string
  arguments: Record<string, unknown>
  status: ToolCallStatus
  result?: string
  error?: string
  startTime: number
  endTime?: number
}

/**
 * AI chat message
 */
export interface AIMessage {
  id: string
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  timestamp: number
  /** Tool calls made by assistant */
  toolCalls?: ToolCallInfo[]
  /** Tool call ID if this is a tool result message */
  toolCallId?: string
}

/**
 * Conversation session
 */
export interface AIConversation {
  id: string
  title: string
  messages: AIMessage[]
  createdAt: number
  updatedAt: number
}

/**
 * Stored conversation history (LRU cache style, max 50 conversations)
 */
const MAX_CONVERSATIONS = 50

export const conversationHistory = useLocalStorage<AIConversation[]>('slidev-ai-conversations', [])

/**
 * Current active conversation ID
 */
export const activeConversationId = ref<string | null>(null)

/**
 * Current conversation messages (computed from active conversation)
 */
export const aiMessages = computed<AIMessage[]>({
  get: () => {
    if (!activeConversationId.value)
      return []
    const conv = conversationHistory.value.find(c => c.id === activeConversationId.value)
    return conv?.messages || []
  },
  set: (messages) => {
    if (!activeConversationId.value)
      return
    const conv = conversationHistory.value.find(c => c.id === activeConversationId.value)
    if (conv) {
      conv.messages = messages
      conv.updatedAt = Date.now()
    }
  },
})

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
 * Generate unique ID
 */
function generateId(prefix: string = 'id'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/**
 * Create a new conversation
 */
export function createConversation(title?: string): AIConversation {
  const conversation: AIConversation = {
    id: generateId('conv'),
    title: title || `Chat ${new Date().toLocaleString()}`,
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }

  // Add to history (at the beginning for recent first)
  conversationHistory.value.unshift(conversation)

  // Trim to max conversations
  if (conversationHistory.value.length > MAX_CONVERSATIONS) {
    conversationHistory.value = conversationHistory.value.slice(0, MAX_CONVERSATIONS)
  }

  // Set as active
  activeConversationId.value = conversation.id

  return conversation
}

/**
 * Switch to a conversation
 */
export function switchConversation(conversationId: string): void {
  const conv = conversationHistory.value.find(c => c.id === conversationId)
  if (conv) {
    activeConversationId.value = conversationId
    // Move to front (most recent)
    const index = conversationHistory.value.indexOf(conv)
    if (index > 0) {
      conversationHistory.value.splice(index, 1)
      conversationHistory.value.unshift(conv)
    }
  }
}

/**
 * Delete a conversation
 */
export function deleteConversation(conversationId: string): void {
  const index = conversationHistory.value.findIndex(c => c.id === conversationId)
  if (index !== -1) {
    conversationHistory.value.splice(index, 1)
    // If deleted active conversation, switch to first or create new
    if (activeConversationId.value === conversationId) {
      if (conversationHistory.value.length > 0) {
        activeConversationId.value = conversationHistory.value[0].id
      }
      else {
        activeConversationId.value = null
      }
    }
  }
}

/**
 * Get current active conversation
 */
export const activeConversation = computed(() => {
  if (!activeConversationId.value)
    return null
  return conversationHistory.value.find(c => c.id === activeConversationId.value) || null
})

/**
 * Ensure there's an active conversation
 */
export function ensureActiveConversation(): AIConversation {
  if (!activeConversationId.value || !activeConversation.value) {
    return createConversation()
  }
  return activeConversation.value
}

/**
 * Add a user message to current conversation
 */
export function addUserMessage(content: string): AIMessage {
  ensureActiveConversation()

  const message: AIMessage = {
    id: generateId('msg'),
    role: 'user',
    content,
    timestamp: Date.now(),
  }

  const conv = activeConversation.value
  if (conv) {
    conv.messages.push(message)
    conv.updatedAt = Date.now()
    // Update title from first user message if default
    if (conv.messages.filter(m => m.role === 'user').length === 1) {
      conv.title = content.slice(0, 50) + (content.length > 50 ? '...' : '')
    }
  }

  return message
}

/**
 * Add an assistant message to current conversation
 */
export function addAssistantMessage(content: string, toolCalls?: ToolCallInfo[]): AIMessage {
  ensureActiveConversation()

  const message: AIMessage = {
    id: generateId('msg'),
    role: 'assistant',
    content,
    timestamp: Date.now(),
    toolCalls,
  }

  const conv = activeConversation.value
  if (conv) {
    conv.messages.push(message)
    conv.updatedAt = Date.now()
  }

  return message
}

/**
 * Add a tool result message to current conversation
 */
export function addToolResultMessage(toolCallId: string, content: string): AIMessage {
  ensureActiveConversation()

  const message: AIMessage = {
    id: generateId('msg'),
    role: 'tool',
    content,
    timestamp: Date.now(),
    toolCallId,
  }

  const conv = activeConversation.value
  if (conv) {
    conv.messages.push(message)
    conv.updatedAt = Date.now()
  }

  return message
}

/**
 * Update tool call status in the last assistant message
 */
export function updateToolCallStatus(
  toolCallId: string,
  status: ToolCallStatus,
  result?: string,
  error?: string,
): void {
  const conv = activeConversation.value
  if (!conv)
    return

  // Find the message containing this tool call
  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const msg = conv.messages[i]
    if (msg.role === 'assistant' && msg.toolCalls) {
      const toolCall = msg.toolCalls.find(tc => tc.id === toolCallId)
      if (toolCall) {
        toolCall.status = status
        if (result !== undefined)
          toolCall.result = result
        if (error !== undefined)
          toolCall.error = error
        if (status === ToolCallStatus.Success || status === ToolCallStatus.Error) {
          toolCall.endTime = Date.now()
        }
        conv.updatedAt = Date.now()
        break
      }
    }
  }
}

/**
 * Update the last assistant message in current conversation
 */
export function updateLastAssistantMessage(content: string): void {
  const conv = activeConversation.value
  if (!conv)
    return

  const lastMessage = conv.messages[conv.messages.length - 1]
  if (lastMessage && lastMessage.role === 'assistant') {
    lastMessage.content = content
    conv.updatedAt = Date.now()
  }
}

/**
 * Clear current conversation messages
 */
export function clearAIMessages(): void {
  const conv = activeConversation.value
  if (conv) {
    conv.messages = []
    conv.updatedAt = Date.now()
  }
  streamingResponse.value = ''
}

/**
 * Clear all conversation history
 */
export function clearAllConversations(): void {
  conversationHistory.value = []
  activeConversationId.value = null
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
