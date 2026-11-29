export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { redactServerLogs, validateConfigOrExit } = await import('./instrumentation-node');
  redactServerLogs();
  validateConfigOrExit();
}
