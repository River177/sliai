/* ---------------------------------------------------------------------------------------------
 *  SSE Stream Processor for AI Responses
 *  Inspired by vscode-copilot-chat SSEProcessor
 *-------------------------------------------------------------------------------------------- */

import type {
  APIUsage,
  ChatCompletionChunk,
  ChatCompletionChunkChoice,
  FinishReason,
  StreamCallback,
  StreamDelta,
  ToolCall,
  ToolCallDelta,
} from './types'

/**
 * Splits a chunk of SSE data into complete lines and remaining partial data
 */
export function splitSSEChunk(chunk: string): [string[], string] {
  const lines = chunk.split('\n')
  const remainder = lines.pop() ?? ''
  return [lines.filter(line => line !== ''), remainder]
}

/**
 * Accumulates tool call deltas into complete tool calls
 */
class ToolCallAccumulator {
  private toolCalls: Map<number, { id: string, name: string, arguments: string }> = new Map()

  update(deltas: ToolCallDelta[]): void {
    for (const delta of deltas) {
      let call = this.toolCalls.get(delta.index)
      if (!call) {
        call = { id: '', name: '', arguments: '' }
        this.toolCalls.set(delta.index, call)
      }

      if (delta.id)
        call.id = delta.id
      if (delta.function?.name)
        call.name += delta.function.name
      if (delta.function?.arguments)
        call.arguments += delta.function.arguments
    }
  }

  getToolCalls(): ToolCall[] {
    return Array.from(this.toolCalls.values()).map(call => ({
      id: call.id,
      type: 'function' as const,
      function: {
        name: call.name,
        arguments: call.arguments,
      },
    }))
  }

  hasToolCalls(): boolean {
    return this.toolCalls.size > 0
  }

  clear(): void {
    this.toolCalls.clear()
  }
}

/**
 * Processes Server-Sent Events (SSE) stream from AI API
 */
export class SSEProcessor {
  private buffer = ''
  private fullText = ''
  private toolCallAccumulator = new ToolCallAccumulator()
  private usage: APIUsage | undefined
  private finishReason: FinishReason | string | null = null
  private model = ''

  constructor(
    private readonly onDelta?: StreamCallback,
    private readonly onError?: (error: Error) => void,
  ) {}

  /**
   * Process a chunk of SSE data
   */
  async processChunk(chunk: string): Promise<void> {
    const [lines, remainder] = splitSSEChunk(this.buffer + chunk)
    this.buffer = remainder

    for (const line of lines) {
      await this.processLine(line)
    }
  }

  /**
   * Process a single SSE line
   */
  private async processLine(line: string): Promise<void> {
    // Skip SSE comments
    if (line.startsWith(':'))
      return

    // Handle data lines
    if (!line.startsWith('data:'))
      return

    const data = line.slice(5).trim()

    // Handle stream end
    if (data === '[DONE]')
      return

    try {
      const json: ChatCompletionChunk = JSON.parse(data)
      await this.processChunkData(json)
    }
    catch {
      this.onError?.(new Error(`Failed to parse SSE data: ${data}`))
    }
  }

  /**
   * Process parsed chunk data
   */
  private async processChunkData(chunk: ChatCompletionChunk): Promise<void> {
    this.model = chunk.model

    if (chunk.usage)
      this.usage = chunk.usage

    if (!chunk.choices || chunk.choices.length === 0)
      return

    for (const choice of chunk.choices) {
      await this.processChoice(choice)
    }
  }

  /**
   * Process a single choice from the chunk
   */
  private async processChoice(choice: ChatCompletionChunkChoice): Promise<void> {
    const { delta, finish_reason } = choice

    if (finish_reason)
      this.finishReason = finish_reason

    // Handle content delta
    if (delta.content) {
      this.fullText += delta.content

      const streamDelta: StreamDelta = {
        text: delta.content,
        finishReason: finish_reason,
      }

      await this.onDelta?.(this.fullText, streamDelta)
    }

    // Handle tool calls
    if (delta.tool_calls) {
      this.toolCallAccumulator.update(delta.tool_calls)
    }

    // Emit tool calls on finish
    if (finish_reason === 'tool_calls' && this.toolCallAccumulator.hasToolCalls()) {
      const streamDelta: StreamDelta = {
        text: '',
        toolCalls: this.toolCallAccumulator.getToolCalls(),
        finishReason: finish_reason,
      }

      await this.onDelta?.(this.fullText, streamDelta)
    }
  }

  /**
   * Finalize processing and return results
   */
  finalize(): {
    text: string
    toolCalls: ToolCall[]
    usage: APIUsage | undefined
    finishReason: FinishReason | string | null
    model: string
  } {
    // Process any remaining buffer
    if (this.buffer.trim()) {
      try {
        const data = this.buffer.startsWith('data:')
          ? this.buffer.slice(5).trim()
          : this.buffer.trim()

        if (data && data !== '[DONE]') {
          const json: ChatCompletionChunk = JSON.parse(data)
          // Synchronously process final chunk
          if (json.choices) {
            for (const choice of json.choices) {
              if (choice.delta.content)
                this.fullText += choice.delta.content

              if (choice.delta.tool_calls)
                this.toolCallAccumulator.update(choice.delta.tool_calls)

              if (choice.finish_reason)
                this.finishReason = choice.finish_reason
            }
          }
          if (json.usage)
            this.usage = json.usage
        }
      }
      catch {
        // Ignore parse errors in final buffer
      }
    }

    return {
      text: this.fullText,
      toolCalls: this.toolCallAccumulator.getToolCalls(),
      usage: this.usage,
      finishReason: this.finishReason,
      model: this.model,
    }
  }

  /**
   * Reset the processor state
   */
  reset(): void {
    this.buffer = ''
    this.fullText = ''
    this.toolCallAccumulator.clear()
    this.usage = undefined
    this.finishReason = null
    this.model = ''
  }
}

/**
 * Create an async iterable from a ReadableStream for SSE processing
 */
export async function* streamToAsyncIterable(
  stream: ReadableStream<Uint8Array>,
): AsyncIterable<string> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done)
        break
      yield decoder.decode(value, { stream: true })
    }
  }
  finally {
    reader.releaseLock()
  }
}

/**
 * Process a streaming response and yield deltas
 */
export async function* processStreamingResponse(
  response: Response,
): AsyncIterable<StreamDelta> {
  if (!response.body)
    throw new Error('Response body is null')

  let buffer = ''
  const toolCallAccumulator = new ToolCallAccumulator()

  for await (const chunk of streamToAsyncIterable(response.body)) {
    const [lines, remainder] = splitSSEChunk(buffer + chunk)
    buffer = remainder

    for (const line of lines) {
      if (line.startsWith(':'))
        continue
      if (!line.startsWith('data:'))
        continue

      const data = line.slice(5).trim()
      if (data === '[DONE]')
        continue

      try {
        const json: ChatCompletionChunk = JSON.parse(data)

        for (const choice of json.choices || []) {
          const { delta, finish_reason } = choice

          if (delta.content) {
            yield {
              text: delta.content,
              finishReason: finish_reason,
            }
          }

          if (delta.tool_calls) {
            toolCallAccumulator.update(delta.tool_calls)
          }

          if (finish_reason === 'tool_calls' && toolCallAccumulator.hasToolCalls()) {
            yield {
              text: '',
              toolCalls: toolCallAccumulator.getToolCalls(),
              finishReason: finish_reason,
            }
          }
        }
      }
      catch {
        // Skip malformed JSON
      }
    }
  }
}
