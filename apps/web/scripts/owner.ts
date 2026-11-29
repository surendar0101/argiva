// The owner command: pnpm owner-account create|reset-password|reset-code --email <email> [--name <name>]
// See src/server/admin/owner-command.ts and the app README. It never prints an error object: those
// can carry the database address and its password.
import { ownerCommand } from '../src/server/admin/owner-command';

try {
  process.exitCode = await ownerCommand(process.argv.slice(2), {
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
} catch {
  console.error('The command failed. Nothing was changed.');
  process.exitCode = 1;
}
