<script setup lang="ts">
import { throttledWatch, useEventListener } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useNav } from '../composables/useNav'
import { useDynamicSlideInfo } from '../composables/useSlideInfo'
import { activeElement, editorHeight, editorWidth, isInputting, showEditor, isEditorVertical as vertical } from '../state'
import { aiPanelRatio, showAIConfigDialog } from '../state/ai'
import AIChatPanel from './AIChatPanel.vue'
import AIConfigDialog from './AIConfigDialog.vue'
import IconButton from './IconButton.vue'
import ShikiEditor from './ShikiEditor.vue'

const props = defineProps<{
  resize?: boolean
}>()

const { currentSlideNo, openInEditor } = useNav()

const tab = ref<'content' | 'note'>('content')
const content = ref('')
const note = ref('')
const dirty = ref(false)

const { info, update } = useDynamicSlideInfo(currentSlideNo)

watch(
  info,
  (v) => {
    if (!isInputting.value) {
      note.value = (v?.note || '').trim()
      const frontmatterPart = v?.frontmatterRaw?.trim() ? `---\n${v.frontmatterRaw.trim()}\n---\n\n` : ''
      content.value = frontmatterPart + (v?.source.contentRaw || '').trim()
      dirty.value = false
    }
  },
  { immediate: true },
)

async function save() {
  dirty.value = false

  let frontmatterRaw: string | undefined
  const contentOnly = content.value.trim().replace(/^---\n([\s\S]*?)\n---\n/, (_, f) => {
    frontmatterRaw = f
    return ''
  })

  await update({
    note: note.value || undefined,
    content: contentOnly,
    frontmatterRaw,
  })
}

function close() {
  showEditor.value = false
}

useEventListener('keydown', (e) => {
  if (activeElement.value?.tagName === 'TEXTAREA' && e.code === 'KeyS' && (e.ctrlKey || e.metaKey)) {
    save()
    e.preventDefault()
  }
})

const contentRef = computed({
  get() { return content.value },
  set(v) {
    if (content.value.trim() !== v.trim())
      dirty.value = true
    content.value = v
  },
})

const noteRef = computed({
  get() { return note.value },
  set(v) {
    note.value = v
    dirty.value = true
  },
})

const handlerDown = ref(false)
const aiDividerDown = ref(false)
const panelContainer = ref<HTMLDivElement>()

function onHandlerDown() {
  handlerDown.value = true
}
function updateSize(v?: number) {
  if (vertical.value)
    editorHeight.value = Math.min(Math.max(300, v ?? editorHeight.value), window.innerHeight - 200)
  else
    editorWidth.value = Math.min(Math.max(318, v ?? editorWidth.value), window.innerWidth - 200)
}
function switchTab(newTab: typeof tab.value) {
  tab.value = newTab
  // @ts-expect-error force cast
  document.activeElement?.blur?.()
}

if (props.resize) {
  useEventListener('pointermove', (e) => {
    if (handlerDown.value) {
      updateSize(vertical.value
        ? window.innerHeight - e.pageY
        : window.innerWidth - e.pageX)
    }
    if (aiDividerDown.value) {
      updateAIPanelRatio(e)
    }
  }, { passive: true })
  useEventListener('pointerup', () => {
    handlerDown.value = false
    aiDividerDown.value = false
  })
  useEventListener('resize', () => {
    updateSize()
  })
}

throttledWatch(
  [content, note],
  () => {
    if (dirty.value)
      save()
  },
  { throttle: 500 },
)

// AI Panel resizing
function onAIDividerDown() {
  aiDividerDown.value = true
}

function updateAIPanelRatio(e: PointerEvent) {
  if (!panelContainer.value)
    return
  const rect = panelContainer.value.getBoundingClientRect()
  const ratio = (e.clientY - rect.top) / rect.height
  aiPanelRatio.value = Math.min(Math.max(0.15, ratio), 0.85)
}

// Apply AI generated content
function applyAIContent(newContent: string) {
  // 解析新内容，分离 frontmatter 和正文
  let frontmatterPart = ''
  let contentPart = newContent

  const frontmatterMatch = newContent.match(/^---\n([\s\S]*?)\n---\n?/)
  if (frontmatterMatch) {
    frontmatterPart = `---\n${frontmatterMatch[1]}\n---\n\n`
    contentPart = newContent.slice(frontmatterMatch[0].length)
  }

  content.value = frontmatterPart + contentPart.trim()
  dirty.value = true
}
</script>

<template>
  <!-- Main resize handle -->
  <div
    v-if="resize" class="fixed bg-gray-400 select-none opacity-0 hover:opacity-10 z-dragging"
    :class="vertical ? 'left-0 right-0 w-full h-10px' : 'top-0 bottom-0 w-10px h-full'" :style="{
      opacity: handlerDown ? '0.3' : undefined,
      bottom: vertical ? `${editorHeight - 5}px` : undefined,
      right: !vertical ? `${editorWidth - 5}px` : undefined,
      cursor: vertical ? 'row-resize' : 'col-resize',
    }" @pointerdown="onHandlerDown"
  />

  <div
    class="shadow bg-main grid grid-rows-[max-content_1fr] h-full overflow-hidden"
    :class="resize ? 'border-l border-gray-400 border-opacity-20' : ''"
    :style="resize ? {
      height: vertical ? `${editorHeight}px` : undefined,
      width: !vertical ? `${editorWidth}px` : undefined,
    } : {}"
  >
    <!-- Header -->
    <div class="flex px-2 py-2 text-xl border-b border-gray-200 dark:border-gray-700">
      <div class="mr-4 rounded flex">
        <IconButton
          title="Switch to content tab" :class="tab === 'content' ? 'text-primary' : ''"
          @click="switchTab('content')"
        >
          <div class="i-carbon:account" />
        </IconButton>
        <IconButton
          title="Switch to notes tab" :class="tab === 'note' ? 'text-primary' : ''"
          @click="switchTab('note')"
        >
          <div class="i-carbon:align-box-bottom-right" />
        </IconButton>
      </div>
      <span class="text-lg pt-0.5">
        {{ tab === 'content' ? 'Slide' : 'Notes' }}
      </span>
      <div class="flex-auto" />
      <IconButton title="AI Settings" @click="showAIConfigDialog = true">
        <div class="i-carbon:machine-learning-model" />
      </IconButton>
      <template v-if="resize">
        <IconButton v-if="vertical" title="Dock to right" @click="vertical = false">
          <div class="i-carbon:open-panel-right" />
        </IconButton>
        <IconButton v-else title="Dock to bottom" @click="vertical = true">
          <div class="i-carbon:open-panel-bottom" />
        </IconButton>
      </template>
      <IconButton title="Open in editor" @click="openInEditor()">
        <div class="i-carbon:launch" />
      </IconButton>
      <IconButton title="Close" @click="close">
        <div class="i-carbon:close" />
      </IconButton>
    </div>

    <!-- Split panel container -->
    <div ref="panelContainer" class="flex flex-col overflow-hidden">
      <!-- AI Chat Panel -->
      <div
        class="overflow-hidden border-b border-gray-200 dark:border-gray-700"
        :style="{ height: `${aiPanelRatio * 100}%` }"
      >
        <AIChatPanel @apply-content="applyAIContent" />
      </div>

      <!-- Resizable divider between AI and Editor -->
      <div
        class="h-1 bg-gray-200 dark:bg-gray-700 hover:bg-primary cursor-row-resize flex-shrink-0 transition-colors"
        :class="{ 'bg-primary': aiDividerDown }"
        @pointerdown="onAIDividerDown"
      />

      <!-- Editor Panel -->
      <div class="flex-1 overflow-hidden p-2" style="background-color: var(--slidev-code-background)">
        <div class="relative h-full overflow-hidden rounded">
          <ShikiEditor v-show="tab === 'content'" v-model="contentRef" placeholder="Create slide content..." />
          <ShikiEditor v-show="tab === 'note'" v-model="noteRef" placeholder="Write some notes..." />
        </div>
      </div>
    </div>
  </div>

  <!-- AI Config Dialog -->
  <AIConfigDialog />
</template>
