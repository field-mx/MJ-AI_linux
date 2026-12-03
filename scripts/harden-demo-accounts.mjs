import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';

function parseArgs(argv) {
  const args = {
    dataDir: process.env.DATA_DIR || join(process.cwd(), 'data'),
    dryRun: false
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--data-dir' && argv[i + 1]) args.dataDir = resolve(argv[++i]);
    else if (argv[i] === '--dry-run') args.dryRun = true;
  }
  return args;
}

export function hardenDemoAccountsInStore(store) {
  const demoIds = new Set();
  let hardenedUsers = 0;

  for (const user of store.users || []) {
    if (user?.isDemo === true) {
      demoIds.add(user.id);
      user.isAdmin = false;
      const salt = randomBytes(16).toString('hex');
      const randomSecret = randomBytes(64).toString('hex');
      user.passwordSalt = salt;
      user.passwordHash = scryptSync(randomSecret, salt, 64).toString('hex');
      hardenedUsers++;
    }
  }

  let clearedSessions = 0;
  if (Array.isArray(store.sessions)) {
    const before = store.sessions.length;
    store.sessions = store.sessions.filter((s) => !demoIds.has(s?.userId));
    clearedSessions = before - store.sessions.length;
  }

  return {
    hardenedUsers,
    clearedSessions,
    preservedDemands: Array.isArray(store.demands) ? store.demands.length : 0,
    preservedConversations: Array.isArray(store.conversations) ? store.conversations.length : 0
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const storePath = join(args.dataDir, 'store.json');
  if (!existsSync(storePath)) {
    console.log(JSON.stringify({ error: 'store.json not found', storePath }));
    process.exitCode = 1;
    return;
  }
  const store = JSON.parse(readFileSync(storePath, 'utf8'));
  const summary = hardenDemoAccountsInStore(store);
  if (!args.dryRun) {
    const tmp = `${storePath}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    renameSync(tmp, storePath);
  }
  console.log(JSON.stringify({ ...summary, dryRun: args.dryRun }));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main();
}
