// The sample shop: pnpm sample-shop add [--count 12] [--yes] | pnpm sample-shop remove [--yes]
// See src/server/sample-shop.ts and the app README. It never prints an error object: those can
// carry the database address and its password. It asks for a typed yes after printing the database
// (--yes skips that); with no terminal to ask at, it refuses unless --yes is given.
import { createInterface } from 'node:readline/promises';
import { sampleShopCommand, type Ask } from '../src/server/sample-shop';

const ask: Ask | undefined = process.stdin.isTTY
  ? async (question) => {
      const lines = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await lines.question(question);
      } finally {
        lines.close();
      }
    }
  : undefined;

try {
  process.exitCode = await sampleShopCommand(process.argv.slice(2), {
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  }, process.env, ask);
} catch {
  console.error('The command failed. Nothing more was changed.');
  process.exitCode = 1;
}
