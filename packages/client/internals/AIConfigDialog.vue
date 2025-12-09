<script setup lang="ts">
import type { AIConfig } from '../state/ai'
import { computed, ref, watch } from 'vue'
import {
  aiConfig,
  AIProvider,
  DEFAULT_ENDPOINTS,
  DEFAULT_MODELS,
  showAIConfigDialog,
} from '../state/ai'
import IconButton from './IconButton.vue'
import Modal from './Modal.vue'

const localConfig = ref<AIConfig>({ ...aiConfig.value })

// Provider options
const providerOptions = [
  { id: AIProvider.OpenAI, name: 'OpenAI' },
  { id: AIProvider.DeepSeek, name: 'DeepSeek' },
  { id: AIProvider.Anthropic, name: 'Anthropic' },
  { id: AIProvider.Google, name: 'Google AI' },
  { id: AIProvider.Custom, name: 'Custom' },
]

// Available models for selected provider
const localModels = computed(() => {
  return DEFAULT_MODELS[localConfig.value.provider] || []
})

watch(showAIConfigDialog, (show) => {
  if (show) {
    localConfig.value = { ...aiConfig.value }
  }
})

// Handle provider change
function onProviderChange(provider: string) {
  localConfig.value.provider = provider
  localConfig.value.apiEndpoint = DEFAULT_ENDPOINTS[provider] || ''
  const models = DEFAULT_MODELS[provider]
  if (models && models.length > 0) {
    localConfig.value.model = models[0].id
  }
  else {
    localConfig.value.model = ''
  }
}

function save() {
  aiConfig.value = { ...localConfig.value }
  showAIConfigDialog.value = false
}

function cancel() {
  showAIConfigDialog.value = false
}
</script>

<template>
  <Modal :model-value="showAIConfigDialog" @update:model-value="showAIConfigDialog = $event">
    <div class="bg-main rounded-lg shadow-xl p-6 w-[500px] max-w-[90vw] max-h-[90vh] overflow-y-auto">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-semibold">
          AI Configuration
        </h2>
        <IconButton title="Close" @click="cancel">
          <div class="i-carbon:close" />
        </IconButton>
      </div>

      <div class="space-y-4">
        <!-- Provider Selection -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">Provider</label>
          <select
            :value="localConfig.provider"
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
            @change="onProviderChange(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="provider in providerOptions" :key="provider.id" :value="provider.id">
              {{ provider.name }}
            </option>
          </select>
        </div>

        <!-- API Endpoint -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">API Endpoint</label>
          <input
            v-model="localConfig.apiEndpoint"
            type="text"
            :placeholder="DEFAULT_ENDPOINTS[localConfig.provider] || 'https://api.example.com/v1/chat/completions'"
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
        </div>

        <!-- API Key -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">API Key</label>
          <input
            v-model="localConfig.apiKey"
            type="password"
            placeholder="sk-..."
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
        </div>

        <!-- Model Selection -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">Model</label>
          <select
            v-if="localModels.length > 0"
            v-model="localConfig.model"
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option v-for="model in localModels" :key="model.id" :value="model.id">
              {{ model.name }}
            </option>
          </select>
          <input
            v-else
            v-model="localConfig.model"
            type="text"
            placeholder="model-name"
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
        </div>

        <!-- Temperature -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">
            Temperature: {{ localConfig.temperature?.toFixed(1) || '0.7' }}
          </label>
          <input
            v-model.number="localConfig.temperature"
            type="range"
            min="0"
            max="2"
            step="0.1"
            class="w-full"
          >
        </div>

        <!-- Max Tokens -->
        <div>
          <label class="block text-sm font-medium mb-1 opacity-70">Max Tokens</label>
          <input
            v-model.number="localConfig.maxTokens"
            type="number"
            min="100"
            max="128000"
            step="100"
            placeholder="4096"
            class="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-600 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
        </div>
      </div>

      <div class="flex justify-end gap-2 mt-6">
        <button
          class="px-4 py-2 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          @click="cancel"
        >
          Cancel
        </button>
        <button
          class="px-4 py-2 rounded bg-primary text-white hover:opacity-90 transition-opacity"
          @click="save"
        >
          Save
        </button>
      </div>
    </div>
  </Modal>
</template>
