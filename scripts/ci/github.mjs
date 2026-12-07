import { execFileSync } from 'node:child_process'

export function githubToken() {
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  try {
    const raw = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', timeout: 10000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }, stdio: ['pipe', 'pipe', 'pipe'] })
    return raw.split('\n').find(line => line.startsWith('password='))?.slice(9).trim() || ''
  } catch { return '' }
}
export async function github(path) {
  const token = githubToken()
  const response = await fetch('https://api.github.com' + path, { signal: AbortSignal.timeout(15000), headers: {
    Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(token ? { Authorization: 'Bearer ' + token } : {})
  } })
  if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}; authenticated=${Boolean(token)}`)
  return response.json()
}
if (process.argv[2]) {
  try {
    const data = await github(process.argv[2])
    console.log(JSON.stringify(data.workflow_runs ? data.workflow_runs.map(run => ({ id: run.id, sha: run.head_sha, status: run.status, conclusion: run.conclusion, url: run.html_url })) : { name: data.full_name, private: data.private, defaultBranch: data.default_branch }))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
