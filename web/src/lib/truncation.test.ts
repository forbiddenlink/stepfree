import type {UIMessageChunk} from 'ai'
import {describe, expect, it} from 'vitest'
import {flagTruncation, TRUNCATED} from './truncation'

async function run(finishReason: 'length' | 'stop'): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<UIMessageChunk>({
    start(controller) {
      controller.enqueue({type: 'finish', finishReason})
      controller.close()
    },
  })
  const out: UIMessageChunk[] = []
  await source.pipeThrough(flagTruncation()).pipeTo(new WritableStream({write: (chunk) => void out.push(chunk)}))
  return out
}

describe('flagTruncation', () => {
  it('adds an error after a length finish', async () => {
    expect(await run('length')).toEqual([{type: 'finish', finishReason: 'length'}, {type: 'error', errorText: TRUNCATED}])
  })

  it('leaves a complete answer alone', async () => {
    expect(await run('stop')).toEqual([{type: 'finish', finishReason: 'stop'}])
  })
})
