// Entry point: reads the environment, then starts the app until told to stop.
import { parseEnv, type Env } from './config/env.js';
import { describeError } from './shared/describe-error.js';
import { startApp } from './start.js';

function loadEnv(): Env {
  try {
    return parseEnv(process.env);
  } catch (error) {
    // Only the message: a stack trace adds noise for a configuration mistake.
    console.error((error as Error).message);
    process.exit(1);
  }
}

const env = loadEnv();

try {
  const app = await startApp(env);
  console.log(`API listening on port ${app.port}`);

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void app.stop().then(() => process.exit(0)));
  }
} catch (error) {
  console.error('Could not start', describeError(error));
  process.exit(1);
}
