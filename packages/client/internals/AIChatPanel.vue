<script setup lang="ts">
import type { AIMessage } from '../state/ai'
import { nextTick, ref, watch } from 'vue'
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
} from '../state/ai'
import IconButton from './IconButton.vue'

const emit = defineEmits<{
  (e: 'applyContent', content: string): void
}>()

const { currentSlideNo } = useNav()
const { info } = useDynamicSlideInfo(currentSlideNo)

const inputMessage = ref('')
const messagesContainer = ref<HTMLDivElement>()
const showHistory = ref(false)

// 自动滚动到底部
function scrollToBottom() {
  nextTick(() => {
    if (messagesContainer.value) {
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
  })
}

watch([aiMessages, streamingResponse], scrollToBottom, { deep: true })

// 构建系统提示
function buildSystemPrompt(): string {
  const currentContent = info.value?.source?.contentRaw || ''
  const frontmatter = info.value?.frontmatterRaw || ''

  return `You are an AI assistant helping to create and edit Slidev presentation slides.
Current slide content:
\`\`\`markdown
${frontmatter ? `---\n${frontmatter}\n---\n\n` : ''}${currentContent}
\`\`\`

Help the user modify or improve their slide content. When providing new slide content, wrap it in a markdown code block with \`\`\`markdown.
Be concise and focus on the slide content.`
}

// 发送消息到 AI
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

  try {
    // 构建消息列表
    const messages = [
      { role: 'system', content: buildSystemPrompt() },
      ...aiMessages.value.map(m => ({ role: m.role, content: m.content })),
    ]

    // 通过后端代理调用 AI API（避免 CORS 问题）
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
        maxTokens: aiConfig.value.maxTokens,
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
            const parsed = JSON.parse(data)
            const content = parsed.choices?.[0]?.delta?.content || ''
            if (content) {
              fullContent += content
              streamingResponse.value = fullContent
            }
          }
          catch {
            // Ignore parse errors for malformed chunks
          }
        }
      }
    }

    // 添加助手消息
    addAssistantMessage(fullContent)
    streamingResponse.value = ''
  }
  catch (error) {
    console.error('AI request failed:', error)
    addAssistantMessage(`Error: ${error instanceof Error ? error.message : 'Request failed'}`)
    streamingResponse.value = ''
  }
  finally {
    aiLoading.value = false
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

      <div
        v-for="(message, index) in aiMessages"
        :key="index"
        class="flex flex-col"
        :class="message.role === 'user' ? 'items-end' : 'items-start'"
      >
        <div
          class="max-w-[85%] rounded-lg px-3 py-2 text-sm"
          :class="message.role === 'user'
            ? 'bg-primary text-white'
            : 'bg-gray-100 dark:bg-gray-800'"
        >
          <div class="whitespace-pre-wrap break-words" v-text="message.content" />
        </div>
        <div v-if="message.role === 'assistant' && extractMarkdownContent(message.content)" class="mt-1">
          <button
            class="text-xs text-primary hover:underline"
            @click="applyContent(message)"
          >
            Apply to slide
          </button>
        </div>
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
