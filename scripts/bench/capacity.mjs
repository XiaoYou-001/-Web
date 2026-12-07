import { fork, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID, createHash } from 'node:crypto'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import os from 'node:os'

if (!process.env.DATABASE_URL) throw new Error('Use an isolated DATABASE_URL')
const durationMs = Number(process.env.BENCH_PHASE_MS || 15000)
const levels = (process.env.BENCH_CONCURRENCY || '1,10,50,100').split(',').map(Number)
if (durationMs < 1000 || durationMs > 600000 || levels.some(n => !Number.isInteger(n) || n < 1 || n > 500)) throw new Error('Invalid benchmark bounds')
const workers = [], phases = []
const percentile = (values, p) => values[Math.min(values.length - 1, Math.floor(values.length * p))] ?? null
try {
  for (let i = 0; i < 2; i++) {
    const child = fork(new URL('../../tests/integration/api-worker.mjs', import.meta.url), { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    workers.push(child)
    const [ready] = await once(child, 'message'); child.base = 'http://127.0.0.1:' + ready.port
  }
  const jsonRequest = async (base, path, body, token, method = 'POST') => {
    const response = await fetch(base + '/api/' + path, { method, signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const data = await response.json(); if (!response.ok) throw new Error('HTTP ' + response.status); return data
  }
  const owner = await jsonRequest(workers[0].base, 'auth/register', { phone: '138' + String(Date.now()).slice(-8), password: 'capacity-test-only' })
  const id = 'capacity-' + randomUUID(), path = 'collaboration/trips/' + id
  await jsonRequest(workers[0].base, 'collaboration/trips', { id, title: '容量测试隔离空间' }, owner.token)
  const expense = { requestId: 'receipt', title: 'Capacity receipt', amountCents: 1, participantIds: [owner.user.id] }
  await jsonRequest(workers[0].base, path + '/ledger/expenses', expense, owner.token)
  for (const concurrency of levels) {
    const began = performance.now(), durations = [], errors = {}
    let count = 0
    await Promise.all(Array.from({ length: concurrency }, async (_, index) => {
      while (performance.now() - began < durationMs) {
        const started = performance.now(), number = count++, base = workers[index % 2].base
        try {
          if (number % 10 === 0) await jsonRequest(base, path + '/comments', { content: 'sample-' + number }, owner.token)
          else if (number % 5 === 0) await jsonRequest(base, path + '/ledger/expenses', expense, owner.token)
          else await jsonRequest(base, path, null, owner.token, 'GET')
        } catch (error) { errors[error.message] = (errors[error.message] || 0) + 1 }
        durations.push(performance.now() - started)
      }
    }))
    const elapsedMs = performance.now() - began, failed = Object.values(errors).reduce((a, b) => a + b, 0)
    durations.sort((a, b) => a - b)
    const phase = { concurrency, requests: count, failed, errors, elapsedMs: Math.round(elapsedMs), requestsPerSecond: Math.round(count * 1000 / elapsedMs), p50Ms: Math.round(percentile(durations, .5)), p95Ms: Math.round(percentile(durations, .95)), p99Ms: Math.round(percentile(durations, .99)), sloPass: failed / count < .01 && percentile(durations, .95) < 500 }
    phases.push(phase); console.log(JSON.stringify(phase))
  }
  const names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean).sort()
  const hash = createHash('sha256')
  for (const name of names) { hash.update(name); hash.update(await readFile(name)) }
  const report = { at: new Date().toISOString(), kind: 'closed-loop-local-http-mixed-workload', topology: 'two Node processes, one PostgreSQL, same host', mix: '80% trip reads, 10% bounded comment writes, 10% idempotent receipts', slo: 'p95 < 500ms and error rate < 1%; proposed local target, not production SLO', sourceDigest: hash.digest('hex'), sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()), node: process.version, cpu: os.cpus()[0]?.model, logicalCPUs: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30), phases }
  await mkdir('logs/reliability', { recursive: true }); await writeFile('logs/reliability/capacity.json', JSON.stringify(report, null, 2))
} finally { workers.forEach(child => child.kill()) }
