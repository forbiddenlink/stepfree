import {describe, expect, it} from 'vitest'
import {refusal} from './Chat'

describe('refusal', () => {
  it("passes on the server's own words, so a daily limit is not reported as a short wait", async () => {
    expect((await refusal(Response.json({error: 'You have reached the daily chat limit.'}, {status: 429}))).message).toBe('You have reached the daily chat limit.')
  })
  it('explains a firewall refusal, which has no message', async () => {
    expect((await refusal(new Response('<html>', {status: 403}))).message).toMatch(/Too many questions/)
  })
})
