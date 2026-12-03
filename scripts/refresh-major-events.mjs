import { join, resolve } from 'node:path';
import { createEventsStore } from '../server/events/store.mjs';
import { runEventsIngest } from '../server/events/ingest.mjs';
import { withContentJobLock } from '../server/storage/content-job-lock.mjs';

function parseArgs(argv) {
  const args = {
    dataDir: process.env.DATA_DIR || join(process.cwd(), 'data'),
    dryRun: false,
    skipRemote: false
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--data-dir' && argv[i + 1]) args.dataDir = resolve(argv[++i]);
    else if (k === '--dry-run') args.dryRun = true;
    else if (k === '--skip-remote') args.skipRemote = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dbPath = join(args.dataDir, 'events.sqlite');
  const contentPath = process.env.CONTENT_DATA_PATH ? resolve(process.env.CONTENT_DATA_PATH) : join(args.dataDir, 'content-store.json');
  const lockTarget = join(args.dataDir, 'events.lock');

  const summary = await withContentJobLock(lockTarget, async () => {
    const store = createEventsStore({ dbPath });
    try {
      return await runEventsIngest({
        store,
        contentPath,
        dryRun: args.dryRun,
        skipRemote: args.skipRemote
      });
    } finally {
      store.close();
    }
  });

  console.log(JSON.stringify(summary));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
