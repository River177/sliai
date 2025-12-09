<script setup lang="ts">
import type { AIMessage, ToolCallInfo } from '../state/ai'
import { nextTick, reactive, ref, watch } from 'vue'
import { useNav } from '../composables/useNav'
import { useDynamicSlideInfo } from '../composables/useSlideInfo'
import {
  activeConversation,
  addAssistantMessage,
  addUserMessage,
  aiConfig,
  aiLoading,
  aiMessages,
  conversationHistory,
  createConversation,
  deleteConversation,
  isAIConfigured,
  showAIConfigDialog,
  streamingResponse,
  switchConversation,
  ToolCallStatus,
} from '../state/ai'
import AIToolCall from './AIToolCall.vue'
import IconButton from './IconButton.vue'

const emit = defineEmits<{
  (e: 'applyContent', content: string): void
}>()

const { currentSlideNo, total: totalSlides } = useNav()
const { info } = useDynamicSlideInfo(currentSlideNo)

const inputMessage = ref('')
const messagesContainer = ref<HTMLDivElement>()
const showHistory = ref(false)

// Track expanded tool calls
const expandedToolCalls = reactive<Set<string>>(new Set())

function toggleToolCall(toolCallId: string) {
  if (expandedToolCalls.has(toolCallId)) {
    expandedToolCalls.delete(toolCallId)
  }
  else {
    expandedToolCalls.add(toolCallId)
  }
}

// Current pending tool calls for streaming display
const pendingToolCalls = ref<ToolCallInfo[]>([])

// 自动滚动到底部
function scrollToBottom() {
  nextTick(() => {
    if (messagesContainer.value) {
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
  })
}

watch([aiMessages, streamingResponse], scrollToBottom, { deep: true })

// Build slide context for tool calling
function buildSlideContext() {
  const currentContent = info.value?.source?.contentRaw || ''
  const frontmatter = info.value?.frontmatterRaw || ''

  return {
    currentSlideNo: currentSlideNo.value,
    totalSlides: totalSlides.value,
    currentSlideContent: currentContent,
    currentSlideFrontmatter: frontmatter,
  }
}

// 发送消息到 AI（使用 Vercel AI SDK 流式响应）
async function sendMessage() {
  if (!inputMessage.value.trim() || aiLoading.value)
    return

  if (!isAIConfigured.value) {
    showAIConfigDialog.value = true
    return
  }

  // 添加用户消息
  addUserMessage(inputMessage.value.trim())
  inputMessage.value = ''
  aiLoading.value = true
  streamingResponse.value = ''
  pendingToolCalls.value = []

  try {
    // 构建消息列表（不包含系统提示，由后端处理）
    const messages = aiMessages.value.map(m => ({
      role: m.role,
      content: m.content,
    }))

    // 通过后端代理调用 AI API（使用 Vercel AI SDK）
    const response = await fetch('/__slidev/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages,
        apiKey: aiConfig.value.apiKey,
        apiEndpoint: aiConfig.value.apiEndpoint,
        model: aiConfig.value.model,
        stream: true,
        temperature: aiConfig.value.temperature,
        maxSteps: 5,
        context: buildSlideContext(),
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`API error: ${response.status} - ${errorText}`)
    }

    const reader = response.body?.getReader()
    const decoder = new TextDecoder()

    if (!reader) {
      throw new Error('No response body')
    }

    let fullContent = ''
    const toolCalls: ToolCallInfo[] = []

    while (true) {
      const { done, value } = await reader.read()
      if (done)
        break

      const chunk = decoder.decode(value, { stream: true })
      const lines = chunk.split('\n').filter(line => line.trim() !== '')

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6)
          if (data === '[DONE]')
            continue

          try {
            const event = JSON.parse(data)
            handleStreamEvent(event, toolCalls, (text) => {
              fullContent += text
              streamingResponse.value = fullContent
            })
          }
          catch {
            // Ignore parse errors for malformed chunks
          }
        }
      }
    }

    // 添加助手消息（包含工具调用信息）
    addAssistantMessage(fullContent, toolCalls.length > 0 ? toolCalls : undefined)
    streamingResponse.value = ''
    pendingToolCalls.value = []
  }
  catch (error) {
    console.error('AI request failed:', error)
    addAssistantMessage(`Error: ${error instanceof Error ? error.message : 'Request failed'}`)
    streamingResponse.value = ''
    pendingToolCalls.value = []
  }
  finally {
    aiLoading.value = false
  }
}

// 处理流式事件
function handleStreamEvent(
  event: {
    type: string
    textDelta?: string
    toolCall?: {
      type: string
      toolCallId: string
      toolName: string
      args?: Record<string, unknown>
      result?: unknown
      error?: string
    }
    text?: string
    finishReason?: string
    error?: string
  },
  toolCalls: ToolCallInfo[],
  onText: (text: string) => void,
) {
  switch (event.type) {
    case 'text-delta':
      if (event.textDelta) {
        onText(event.textDelta)
      }
      break

    case 'tool-call':
      if (event.toolCall) {
        const { toolCall } = event
        if (toolCall.type === 'tool-call-start') {
          // 新的工具调用开始
          const newToolCall: ToolCallInfo = {
            id: toolCall.toolCallId,
            name: toolCall.toolName,
            arguments: toolCall.args || {},
            status: ToolCallStatus.Running,
            startTime: Date.now(),
          }
          toolCalls.push(newToolCall)
          pendingToolCalls.value = [...toolCalls]

          // 处理工具动作（如果需要前端执行）
          handleToolAction(newToolCall)
        }
        else if (toolCall.type === 'tool-call-result') {
          // 工具调用完成
          const existingCall = toolCalls.find(tc => tc.id === toolCall.toolCallId)
          if (existingCall) {
            existingCall.status = toolCall.error ? ToolCallStatus.Error : ToolCallStatus.Success
            existingCall.result = toolCall.result ? JSON.stringify(toolCall.result, null, 2) : undefined
            existingCall.error = toolCall.error
            existingCall.endTime = Date.now()
            pendingToolCalls.value = [...toolCalls]
          }
        }
      }
      break

    case 'error':
      console.error('Stream error:', event.error)
      break

    case 'finish':
      // 流结束
      break
  }
}

// 处理工具动作（前端执行）
// 注意：大部分工具调用由后端处理，前端只处理导航等 UI 相关操作
function handleToolAction(toolCall: ToolCallInfo) {
  const args = toolCall.arguments as Record<string, unknown>

  switch (toolCall.name) {
    case 'navigateToSlide':
      // 导航到指定幻灯片
      if (typeof args.slideNumber === 'number') {
        // 使用 Vue Router 或 Slidev 导航
        window.location.hash = `/${args.slideNumber}`
      }
      break

    case 'updateSlideContent':
    case 'insertSlide':
    case 'deleteSlide':
      // 这些操作由后端处理，前端只显示工具调用状态
      // 不需要在这里 emit，后端会返回工具调用结果
      console.log('[AI] Tool action handled by backend:', toolCall.name, args)
      break
  }
}

// 从消息中提取 markdown 代码块
function extractMarkdownContent(content: string): string | null {
  const match = content.match(/```(?:markdown|md)?\n([\s\S]*?)```/)
  return match ? match[1].trim() : null
}

// 应用 AI 生成的内容
function applyContent(message: AIMessage) {
  const content = extractMarkdownContent(message.content)
  if (content) {
    emit('applyContent', content)
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    sendMessage()
  }
}
</script>

<template>
  <div class="flex flex-col h-full relative">
    <!-- Header -->
    <div class="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-700">
      <div class="flex items-center gap-2">
        <IconButton title="Chat History" @click="showHistory = !showHistory">
          <div class="i-carbon:recently-viewed" />
        </IconButton>
        <span class="font-medium text-sm truncate max-w-32">
          {{ activeConversation?.title || 'New Chat' }}
        </span>
      </div>
      <div class="flex items-center gap-1">
        <IconButton title="New Chat" @click="createConversation()">
          <div class="i-carbon:add" />
        </IconButton>
        <IconButton title="Settings" @click="showAIConfigDialog = true">
          <div class="i-carbon:settings" />
        </IconButton>
      </div>
    </div>

    <!-- History Sidebar -->
    <div
      v-if="showHistory"
      class="absolute top-12 left-0 bottom-0 w-56 bg-main border-r border-gray-200 dark:border-gray-700 z-10 flex flex-col"
    >
      <div class="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-700">
        <span class="text-sm font-medium">History</span>
        <IconButton title="Close" @click="showHistory = false">
          <div class="i-carbon:close" />
        </IconButton>
      </div>
      <div class="flex-1 overflow-y-auto">
        <div
          v-for="conv in conversationHistory"
          :key="conv.id"
          class="group flex items-center gap-2 px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
          :class="{ 'bg-gray-100 dark:bg-gray-800': conv.id === activeConversation?.id }"
          @click="switchConversation(conv.id); showHistory = false"
        >
          <div class="i-carbon:chat text-gray-400 flex-shrink-0" />
          <span class="flex-1 text-sm truncate">{{ conv.title }}</span>
          <IconButton
            title="Delete"
            class="opacity-0 group-hover:opacity-100"
            @click.stop="deleteConversation(conv.id)"
          >
            <div class="i-carbon:trash-can text-xs" />
          </IconButton>
        </div>
        <div v-if="conversationHistory.length === 0" class="px-3 py-4 text-center text-gray-400 text-sm">
          No conversations yet
        </div>
      </div>
    </div>

    <!-- Messages -->
    <div ref="messagesContainer" class="flex-1 overflow-y-auto p-3 space-y-3">
      <template v-if="aiMessages.length === 0 && !streamingResponse">
        <div class="text-center text-gray-500 dark:text-gray-400 py-8">
          <div class="i-carbon:chat-bot text-4xl mx-auto mb-2 opacity-50" />
          <p class="text-sm">
            Ask AI to help with your slides
          </p>
        </div>
      </template>

      <template v-for="(message, index) in aiMessages" :key="index">
        <!-- User message -->
        <div
          v-if="message.role === 'user'"
          class="flex flex-col items-end"
        >
          <div class="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-primary text-white">
            <div class="whitespace-pre-wrap break-words" v-text="message.content" />
          </div>
        </div>

        <!-- Assistant message -->
        <div
          v-else-if="message.role === 'assistant'"
          class="flex flex-col items-start space-y-2"
        >
          <!-- Tool calls visualization -->
          <div v-if="message.toolCalls?.length" class="w-full max-w-[90%] space-y-1">
            <AIToolCall
              v-for="toolCall in message.toolCalls"
              :key="toolCall.id"
              :tool-call="toolCall"
              :expanded="expandedToolCalls.has(toolCall.id)"
              @toggle="toggleToolCall(toolCall.id)"
            />
          </div>

          <!-- Message content -->
          <div
            v-if="message.content"
            class="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-gray-100 dark:bg-gray-800"
          >
            <div class="whitespace-pre-wrap break-words" v-text="message.content" />
          </div>

          <!-- Apply button -->
          <div v-if="extractMarkdownContent(message.content)" class="ml-1">
            <button
              class="text-xs text-primary hover:underline"
              @click="applyContent(message)"
            >
              Apply to slide
            </button>
          </div>
        </div>

        <!-- Tool result message (usually hidden, but can show if needed) -->
        <div
          v-else-if="message.role === 'tool'"
          class="flex flex-col items-start"
        >
          <div class="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
            <div class="text-xs text-blue-500 mb-1">
              Tool Result
            </div>
            <div class="whitespace-pre-wrap break-words text-xs" v-text="message.content" />
          </div>
        </div>
      </template>

      <!-- Pending tool calls during streaming -->
      <div v-if="pendingToolCalls.length > 0" class="w-full space-y-1">
        <AIToolCall
          v-for="toolCall in pendingToolCalls"
          :key="toolCall.id"
          :tool-call="toolCall"
          :expanded="expandedToolCalls.has(toolCall.id)"
          @toggle="toggleToolCall(toolCall.id)"
        />
      </div>

      <!-- Streaming response -->
      <div v-if="streamingResponse" class="flex flex-col items-start">
        <div class="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-gray-100 dark:bg-gray-800">
          <div class="whitespace-pre-wrap break-words" v-text="streamingResponse" />
          <span class="inline-block w-2 h-4 bg-current animate-pulse" />
        </div>
      </div>
    </div>

    <!-- Input -->
    <div class="border-t border-gray-200 dark:border-gray-700 p-3">
      <div class="flex gap-2">
        <textarea
          v-model="inputMessage"
          :disabled="aiLoading"
          placeholder="Ask AI to help..."
          rows="2"
          class="flex-1 px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent resize-none focus:outline-none focus:ring-2 focus:ring-primary text-sm"
          @keydown="handleKeydown"
        />
        <button
          :disabled="aiLoading || !inputMessage.trim()"
          class="px-3 py-2 rounded bg-primary text-white hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          @click="sendMessage"
        >
          <div v-if="aiLoading" class="i-svg-spinners:ring-resize" />
          <div v-else class="i-carbon:send" />
        </button>
      </div>
    </div>
  </div>
</template>
