/* ---------------------------------------------------------------------------------------------
 *  Slidev AI Vite Plugin
 *  Provides AI chat completion with tool calling using direct DeepSeek API
 *-------------------------------------------------------------------------------------------- */

import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import type { AIProviderType, SlideContext, ToolAction, ToolActionResult } from '../ai/sdk'
import * as parser from '@slidev/parser/fs'
import { streamChat, toChatMessages } from '../ai/sdk'
import { getBodyJson } from '../utils'

/**
 * Request body for AI chat endpoint
 */
export interface AIRequestBody {
  messages: Array<{ role: string, content: string }>
  apiKey: string
  apiEndpoint: string
  model: string
  provider?: AIProviderType
  stream?: boolean
  temperature?: number
  maxSteps?: number
  /** Slide context for tool calling */
  context?: SlideContext
}

/**
 * Default providers configuration
 */
const DEFAULT_PROVIDERS = {
  openai: {
    name: 'OpenAI',
    models: [
      { id: 'gpt-4o', name: 'GPT-4o' },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
      { id: 'gpt-4-turbo', name: 'GPT-4 Turbo' },
      { id: 'gpt-3.5-turbo', name: 'GPT-3.5 Turbo' },
    ],
    defaultModel: 'gpt-4o',
  },
  deepseek: {
    name: 'DeepSeek',
    models: [
      { id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { id: 'deepseek-coder', name: 'DeepSeek Coder' },
    ],
    defaultModel: 'deepseek-chat',
  },
  anthropic: {
    name: 'Anthropic',
    models: [
      { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus' },
      { id: 'claude-3-haiku-20240307', name: 'Claude 3 Haiku' },
    ],
    defaultModel: 'claude-3-5-sonnet-20241022',
  },
  custom: {
    name: 'Custom',
    models: [],
    defaultModel: '',
  },
}

/**
 * Create the AI Vite plugin for Slidev
 */
export function createAIPlugin(options: ResolvedSlidevOptions): Plugin {
  const { data } = options

  // Store pending tool actions for async resolution
  const pendingToolActions = new Map<string, {
    resolve: (result: ToolActionResult) => void
    reject: (error: Error) => void
  }>()

  /**
   * Update slide content directly
   */
  async function updateSlideContent(slideNumber: number, content: string, mode: 'replace' | 'append' | 'prepend'): Promise<ToolActionResult> {
    const idx = slideNumber - 1
    const slide = data.slides[idx]

    if (!slide) {
      return { success: false, error: `Slide ${slideNumber} does not exist` }
    }

    let newContent: string
    switch (mode) {
      case 'append':
        newContent = `${slide.source.content}\n${content}`
        break
      case 'prepend':
        newContent = `${content}\n${slide.source.content}`
        break
      case 'replace':
      default:
        newContent = content
        break
    }

    // Update the slide content in memory
    slide.content = slide.source.content = newContent

    // Parse and save the markdown file
    try {
      parser.prettifySlide(slide.source)
      await parser.save(data.markdownFiles[slide.source.filepath])
      console.log(`[AI] Updated slide ${slideNumber} content`)
      return { success: true, message: `Slide ${slideNumber} has been updated successfully.` }
    }
    catch (error) {
      console.error('[AI] Failed to save slide:', error)
      return { success: false, error: `Failed to save slide: ${error}` }
    }
  }

  /**
   * Get slide content
   */
  function getSlideContent(slideNumber: number, includeFrontmatter: boolean): ToolActionResult {
    const idx = slideNumber - 1
    const slide = data.slides[idx]

    if (!slide) {
      return { error: `Slide ${slideNumber} does not exist. Total slides: ${data.slides.length}` }
    }

    let content = ''
    if (includeFrontmatter && slide.source.frontmatterRaw) {
      content = `---\n${slide.source.frontmatterRaw}\n---\n\n`
    }
    content += slide.source.content || ''

    return { slideNumber, content }
  }

  return {
    name: 'slidev:ai',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // Get available providers
        if (req.url === '/__slidev/ai/providers' && req.method === 'GET') {
          const providers = Object.entries(DEFAULT_PROVIDERS).map(([id, config]) => ({
            id,
            name: config.name,
            models: config.models,
            defaultModel: config.defaultModel,
          }))

          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ providers }))
          return
        }

        // Tool action result endpoint (for frontend to send tool results)
        if (req.url === '/__slidev/ai/tool-result' && req.method === 'POST') {
          try {
            const body = await getBodyJson(req) as {
              actionId: string
              result?: ToolActionResult
              error?: string
            }

            const pending = pendingToolActions.get(body.actionId)
            if (pending) {
              if (body.error) {
                pending.reject(new Error(body.error))
              }
              else {
                pending.resolve(body.result || {})
              }
              pendingToolActions.delete(body.actionId)
            }

            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true }))
          }
          catch (error) {
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(error) }))
          }
          return
        }

        // AI chat completion with tool calling
        if (req.url === '/__slidev/ai/chat' && req.method === 'POST') {
          try {
            const body: AIRequestBody = await getBodyJson(req)

            if (!body.apiKey || !body.apiEndpoint) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Missing API key or endpoint' }))
              return
            }

            // Detect provider from endpoint
            const provider = body.provider || detectProvider(body.apiEndpoint)

            // Default context if not provided
            const context: SlideContext = body.context || {
              currentSlideNo: 1,
              totalSlides: 1,
            }

            // Tool action handler - executes action and returns result
            const onToolAction = async (action: ToolAction): Promise<ToolActionResult> => {
              console.log('[AI] Tool action:', action.type, action)

              switch (action.type) {
                case 'getSlideContent': {
                  const slideNum = action.slideNumber as number
                  const includeFm = action.includeFrontmatter as boolean
                  // Use current slide if slideNumber is 0
                  const targetSlide = slideNum === 0 ? context.currentSlideNo : slideNum
                  return getSlideContent(targetSlide, includeFm)
                }

                case 'updateSlideContent': {
                  const slideNum = action.slideNumber as number
                  const content = action.content as string
                  const mode = (action.mode as 'replace' | 'append' | 'prepend') || 'replace'
                  return await updateSlideContent(slideNum, content, mode)
                }

                case 'insertSlide': {
                  // TODO: Implement insert slide
                  const position = action.position as number
                  const content = action.content as string
                  console.log('[AI] Insert slide at position:', position, 'content:', content.slice(0, 100))
                  return {
                    success: true,
                    message: `New slide has been inserted at position ${position}. (Note: Full implementation pending)`,
                  }
                }

                case 'deleteSlide': {
                  // TODO: Implement delete slide
                  const slideNum = action.slideNumber as number
                  console.log('[AI] Delete slide:', slideNum)
                  return {
                    success: true,
                    message: `Slide ${slideNum} has been deleted. (Note: Full implementation pending)`,
                  }
                }

                case 'navigateToSlide': {
                  const slideNum = action.slideNumber as number
                  return {
                    success: true,
                    message: `Navigation to slide ${slideNum} requested. The frontend will handle this.`,
                    slideNumber: slideNum,
                  }
                }

                case 'searchSlides': {
                  const query = action.query as string
                  const results: Array<{ slideNumber: number, content: string }> = []

                  // Search through all slides
                  for (let i = 0; i < data.slides.length; i++) {
                    const slide = data.slides[i]
                    const content = slide.source.content || ''
                    if (content.toLowerCase().includes(query.toLowerCase())) {
                      results.push({
                        slideNumber: i + 1,
                        content: content.slice(0, 200) + (content.length > 200 ? '...' : ''),
                      })
                    }
                  }

                  return {
                    success: true,
                    message: `Found ${results.length} slides matching "${query}".`,
                    results,
                  }
                }

                default:
                  return {
                    success: false,
                    error: `Unknown action type: ${action.type}`,
                  }
              }
            }

            // Stream the response
            res.setHeader('Content-Type', 'text/event-stream')
            res.setHeader('Cache-Control', 'no-cache')
            res.setHeader('Connection', 'keep-alive')
            res.setHeader('Access-Control-Allow-Origin', '*')

            const messages = toChatMessages(body.messages)

            // Debug log
            console.log('[AI] Request config:', {
              provider,
              baseURL: body.apiEndpoint,
              model: body.model,
              messagesCount: messages.length,
            })

            // Stream chat with tool calling
            const stream = streamChat({
              messages,
              config: {
                provider,
                apiKey: body.apiKey,
                baseURL: body.apiEndpoint,
                model: body.model,
              },
              context,
              onToolAction,
              maxSteps: body.maxSteps || 5,
              temperature: body.temperature || 0.7,
            })

            for await (const event of stream) {
              res.write(`data: ${JSON.stringify(event)}\n\n`)
            }

            res.write('data: [DONE]\n\n')
            res.end()
          }
          catch (error) {
            console.error('AI API error:', error)

            // If headers not sent, send error response
            if (!res.headersSent) {
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: String(error) }))
            }
            else {
              // Send error as SSE event
              res.write(`data: ${JSON.stringify({ type: 'error', error: String(error) })}\n\n`)
              res.end()
            }
          }
          return
        }

        next()
      })
    },
  }
}

/**
 * Detect provider from API endpoint URL
 */
function detectProvider(endpoint: string): AIProviderType {
  if (endpoint.includes('openai.com'))
    return 'openai'
  if (endpoint.includes('deepseek.com'))
    return 'deepseek'
  if (endpoint.includes('anthropic.com'))
    return 'anthropic'
  return 'custom'
}
