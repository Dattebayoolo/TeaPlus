/**
 * Runs once when the Node.js server starts, before extension repositories are fetched.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./server/trust-certificates');
  }
}
