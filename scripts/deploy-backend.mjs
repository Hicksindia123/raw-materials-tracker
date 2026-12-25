#!/usr/bin/env node
/**
 * Pushes backend/ to Apps Script with clasp and moves the EXISTING Web App deployment to the
 * new code, so the /exec URL never changes. Then checks the live health endpoint.
 *
 * Usage (from the project root):   node scripts/deploy-backend.mjs ["what changed"]
 * Needs: clasp logged in as the Sheet owner, backend/.clasp.json (scriptId), backend/deployment.json.
 */
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const backend = path.join(root, 'backend')

const { deploymentId } = JSON.parse(readFileSync(path.join(backend, 'deployment.json'), 'utf8'))
const apiVersion = /var API_VERSION = '([^']+)'/.exec(readFileSync(path.join(backend, 'Code.gs'), 'utf8'))?.[1]
const note = (process.argv[2] || '').replace(/["\r\n]/g, ' ').trim()
const description = `v${apiVersion}${note ? ` - ${note}` : ''}`.slice(0, 100)

function clasp(args) {
  console.log(`\n$ clasp ${args}`)
  const out = execSync(`clasp ${args}`, { cwd: backend, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  console.log(out.trim())
  return out
}

try {
  clasp('push --force')

  const versionOut = clasp(`create-version "${description}"`)
  const version = /version\s+(\d+)/i.exec(versionOut)?.[1]
  if (!version) throw new Error('Could not read the new version number from clasp output.')

  clasp(`update-deployment ${deploymentId} --versionNumber ${version} --description "${description}"`)

  const url = `https://script.google.com/macros/s/${deploymentId}/exec`
  console.log(`\nChecking ${url}`)
  const health = await (await fetch(url, { redirect: 'follow' })).json()
  console.log(JSON.stringify(health.data, null, 2))

  if (health.data?.version !== apiVersion) {
    console.error(`\n✘ Live version is ${health.data?.version}, expected ${apiVersion}. Wait a minute and open the URL again.`)
    process.exit(1)
  }
  console.log(`\n✔ Deployed ${description} as version ${version}. URL unchanged:\n  ${url}`)
} catch (err) {
  console.error(`\n✘ Deploy failed: ${err.stderr?.toString() || err.message}`)
  process.exit(1)
}
