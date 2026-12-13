// Entry point: reads the environment, builds the app and starts listening.
import { createApp } from './app.js';
import { parseEnv, type Env } from './config/env.js';
import { createDatabase } from './db/client.js';
import { systemClock } from './shared/clock.js';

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

const { db } = createDatabase(env.DATABASE_URL);
const app = createApp({ clock: systemClock, db, jwtSecret: env.JWT_SECRET });

app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`API listening on port ${env.PORT}`);
});
