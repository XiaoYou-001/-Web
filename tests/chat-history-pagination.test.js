import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ChatService } from '../src/services/chatService.js'

test('database history follows stable numeric cursors to completion', async () => {
  const calls = []
  const service = new ChatService({ httpEndpoint: 'http://fixture/history', fetchImpl: async url => {
    calls.push(new URL(url))
    return { ok: true, json: async () => ({ messages: [{ roomId: 'food', id: 'm' + calls.length }], nextCursor: calls.length, hasMore: calls.length < 3 }) }
  } })
  const rows = await service.fetchHistory({ roomId: 'food', afterId: 'old' })
  assert.equal(rows.length, 3)
  assert.equal(rows.complete, true)
  assert.equal(calls[1].searchParams.get('cursor'), '1')
  assert.equal(calls[1].searchParams.has('afterId'), false)
})

test('expired or stalled cursors fail explicitly instead of returning partial success', async () => {
  for (const incomplete of [true, false]) {
    const service = new ChatService({ httpEndpoint: 'http://fixture/history', fetchImpl: async () => ({ ok: true, json: async () => ({ messages: [], historyIncomplete: incomplete, nextCursor: 1, hasMore: true }) }) })
    await assert.rejects(service.fetchHistory({ roomId: 'food', afterId: 'old' }), incomplete ? { code: 'HISTORY_INCOMPLETE' } : /游标未推进/)
  }
})
