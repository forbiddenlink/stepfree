// Manual retention run. DRY RUN by default: prints how many resolved outages would be deleted.
// Pass --apply to actually delete them. The scheduled ingest (outages.ts) applies the same rule.
import {pruneResolvedOutages} from './retention'
import {sanity} from './lib'

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')
  const r = await pruneResolvedOutages(sanity(), new Date().toISOString(), {dryRun: !apply})
  console.log(`${apply ? 'deleted' : 'would delete'} ${r.expired + r.overflow} resolved outages (${r.expired} expired, ${r.overflow} over cap)`)
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
