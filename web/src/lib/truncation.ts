import type {UIMessageChunk} from 'ai'

/** errorText the chat route sends when the model stopped at its output cap. Read by the client. */
export const TRUNCATED = 'TRUNCATED'

/** Follows a `length` finish with an error chunk, so a clipped (or empty) answer is not shown as complete. */
export function flagTruncation(): TransformStream<UIMessageChunk, UIMessageChunk> {
  return new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(chunk)
      if (chunk.type === 'finish' && chunk.finishReason === 'length') {
        controller.enqueue({type: 'error', errorText: TRUNCATED})
      }
    },
  })
}
