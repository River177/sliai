/* ---------------------------------------------------------------------------------------------
 *  Slidev AI Vite Plugin
 *  Provides AI chat completion proxy and configuration endpoints
 *-------------------------------------------------------------------------------------------- */

import type { ResolvedSlidevOptions } from '@slidev/types'
import type { Plugin } from 'vite'
import type { AIProviderConfig, ChatMessage } from '../ai'
import {
  AIProvider,
  DEFAULT_PROVIDERS,
  FetchResponseKind,
  getEndpointManager,
} from '../ai'
import { getBodyJson } from '../utils'

/**
 * Request body for AI chat endpoint
 */
export interface AIRequestBody {
  messages: ChatMessage[]
  apiKey: string
  apiEndpoint: string
  model: string
  stream?: boolean
  temperature?: number
  maxTokens?: number
}

/**
 * Request body for provider configuration
 */
export interface AIConfigRequestBody {
  provider: string
  apiKey: string
  apiEndpoint?: string
  defaultModel?: string
}

/**
 * Create the AI Vite plugin for Slidev
 */
export function createAIPlugin(_options: ResolvedSlidevOptions): Plugin {
  const manager = getEndpointManager()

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

        // Configure a provider
        if (req.url === '/__slidev/ai/config' && req.method === 'POST') {
          try {
            const body: AIConfigRequestBody = await getBodyJson(req)

            if (!body.provider || !body.apiKey) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Missing provider or API key' }))
              return
            }

            manager.configureProvider(body.provider, body.apiKey, {
              apiEndpoint: body.apiEndpoint,
              defaultModel: body.defaultModel,
            })
            manager.setActiveProvider(body.provider)

            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: true }))
          }
          catch (error) {
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(error) }))
          }
          return
        }

        // AI chat completion proxy endpoint
        if (req.url === '/__slidev/ai/chat' && req.method === 'POST') {
          try {
            const body: AIRequestBody = await getBodyJson(req)

            if (!body.apiKey || !body.apiEndpoint) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Missing API key or endpoint' }))
              return
            }

            // Configure provider on-the-fly if needed
            const providerId = detectProvider(body.apiEndpoint)
            const providerConfig: AIProviderConfig = {
              id: providerId,
              name: providerId,
              apiEndpoint: body.apiEndpoint,
              apiKey: body.apiKey,
              defaultModel: body.model,
              models: [{ id: body.model, name: body.model }],
            }

            manager.registerProvider(providerConfig)
            manager.setActiveProvider(providerId)

            if (body.stream) {
              // Stream the response
              res.setHeader('Content-Type', 'text/event-stream')
              res.setHeader('Cache-Control', 'no-cache')
              res.setHeader('Connection', 'keep-alive')

              const result = await manager.chatStream(
                body.messages,
                async (fullText, delta) => {
                  // Send delta as SSE
                  const chunk = {
                    choices: [{
                      delta: { content: delta.text },
                      finish_reason: delta.finishReason,
                    }],
                  }
                  res.write(`data: ${JSON.stringify(chunk)}\n\n`)
                },
                {
                  model: body.model,
                  temperature: body.temperature,
                  maxTokens: body.maxTokens,
                },
              )

              if (result.type === FetchResponseKind.Success) {
                res.write('data: [DONE]\n\n')
              }
              else if (result.type === FetchResponseKind.Failed) {
                res.write(`data: ${JSON.stringify({ error: result.error })}\n\n`)
              }

              res.end()
            }
            else {
              // Non-streaming response
              const result = await manager.chat(body.messages, {
                model: body.model,
                temperature: body.temperature,
                maxTokens: body.maxTokens,
              })

              res.setHeader('Content-Type', 'application/json')

              if (result.type === FetchResponseKind.Success) {
                res.end(JSON.stringify({
                  choices: [{
                    message: { role: 'assistant', content: result.text },
                    finish_reason: result.finishReason,
                  }],
                  usage: result.usage,
                  model: result.model,
                }))
              }
              else if (result.type === FetchResponseKind.Failed) {
                res.statusCode = result.status || 500
                res.end(JSON.stringify({ error: result.error }))
              }
              else {
                res.statusCode = 499
                res.end(JSON.stringify({ error: 'Request canceled' }))
              }
            }
          }
          catch (error) {
            console.error('AI API error:', error)
            res.statusCode = 500
            res.end(JSON.stringify({ error: String(error) }))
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
function detectProvider(endpoint: string): string {
  if (endpoint.includes('openai.com'))
    return AIProvider.OpenAI
  if (endpoint.includes('deepseek.com'))
    return AIProvider.DeepSeek
  if (endpoint.includes('anthropic.com'))
    return AIProvider.Anthropic
  if (endpoint.includes('googleapis.com'))
    return AIProvider.Google
  if (endpoint.includes('azure.com'))
    return AIProvider.Azure
  return AIProvider.Custom
}
