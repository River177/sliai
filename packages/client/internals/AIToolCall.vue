<script setup lang="ts">
import type { ToolCallInfo } from '../state/ai'
import { computed } from 'vue'
import { ToolCallStatus } from '../state/ai'

const props = defineProps<{
  toolCall: ToolCallInfo
  expanded?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle'): void
}>()

// Status icon and color
const statusConfig = computed(() => {
  switch (props.toolCall.status) {
    case ToolCallStatus.Pending:
      return { icon: 'i-carbon:time', color: 'text-gray-400', bg: 'bg-gray-100 dark:bg-gray-800' }
    case ToolCallStatus.Running:
      return { icon: 'i-svg-spinners:ring-resize', color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-900/20' }
    case ToolCallStatus.Success:
      return { icon: 'i-carbon:checkmark', color: 'text-green-500', bg: 'bg-green-50 dark:bg-green-900/20' }
    case ToolCallStatus.Error:
      return { icon: 'i-carbon:warning', color: 'text-red-500', bg: 'bg-red-50 dark:bg-red-900/20' }
    default:
      return { icon: 'i-carbon:help', color: 'text-gray-400', bg: 'bg-gray-100 dark:bg-gray-800' }
  }
})

// Format tool name for display
const displayName = computed(() => {
  return props.toolCall.name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, l => l.toUpperCase())
})

// Format duration
const duration = computed(() => {
  if (!props.toolCall.endTime)
    return null
  const ms = props.toolCall.endTime - props.toolCall.startTime
  if (ms < 1000)
    return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
})

// Format arguments for display
const formattedArgs = computed(() => {
  try {
    return JSON.stringify(props.toolCall.arguments, null, 2)
  }
  catch {
    return String(props.toolCall.arguments)
  }
})
</script>

<template>
  <div
    class="rounded-lg border transition-all"
    :class="[
      statusConfig.bg,
      props.expanded ? 'border-gray-300 dark:border-gray-600' : 'border-transparent',
    ]"
  >
    <!-- Header -->
    <div
      class="flex items-center gap-2 px-3 py-2 cursor-pointer select-none"
      @click="emit('toggle')"
    >
      <!-- Status Icon -->
      <div class="text-sm flex-shrink-0" :class="[statusConfig.icon, statusConfig.color]" />

      <!-- Tool Name -->
      <span class="font-medium text-sm flex-1 truncate">
        {{ displayName }}
      </span>

      <!-- Duration -->
      <span v-if="duration" class="text-xs text-gray-400">
        {{ duration }}
      </span>

      <!-- Expand/Collapse Icon -->
      <div
        class="i-carbon:chevron-down text-gray-400 transition-transform text-xs"
        :class="{ 'rotate-180': expanded }"
      />
    </div>

    <!-- Expanded Content -->
    <div v-if="expanded" class="px-3 pb-3 space-y-2">
      <!-- Arguments -->
      <div v-if="Object.keys(toolCall.arguments).length > 0">
        <div class="text-xs text-gray-500 mb-1">
          Arguments
        </div>
        <pre class="text-xs bg-gray-100 dark:bg-gray-900 rounded p-2 overflow-x-auto max-h-32 overflow-y-auto">{{ formattedArgs }}</pre>
      </div>

      <!-- Result -->
      <div v-if="toolCall.result">
        <div class="text-xs text-gray-500 mb-1">
          Result
        </div>
        <pre class="text-xs bg-gray-100 dark:bg-gray-900 rounded p-2 overflow-x-auto max-h-32 overflow-y-auto whitespace-pre-wrap">{{ toolCall.result }}</pre>
      </div>

      <!-- Error -->
      <div v-if="toolCall.error">
        <div class="text-xs text-red-500 mb-1">
          Error
        </div>
        <pre class="text-xs bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded p-2 overflow-x-auto">{{ toolCall.error }}</pre>
      </div>
    </div>
  </div>
</template>
