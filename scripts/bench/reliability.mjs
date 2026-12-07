import { spawn } from 'node:child_process'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'

const started = Date.now()
const child = spawn(process.execPath, ['--test', 'tests/integration/postgres.test.js'], { env: process.env })
let output = ''
child.stdout.on('data', chunk => { output += chunk; process.stdout.write(chunk) })
child.stderr.on('data', chunk => { output += chunk; process.stderr.write(chunk) })
const code = await new Promise(resolve => child.once('exit', resolve))
const report = { sha: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()), node: process.version, platform: os.platform(), cpu: os.cpus()[0]?.model, durationMs: Date.now() - started, exitCode: code, output }
await mkdir('logs/reliability', { recursive: true })
await writeFile('logs/reliability/latest.json', JSON.stringify(report, null, 2))
process.exitCode = code || 0
