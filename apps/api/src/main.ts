import { loadConfigOrExit } from '@hamdam/config';
import { createApp } from './bootstrap';

async function main() {
  const config = loadConfigOrExit();
  const app = await createApp(config);
  await app.listen(config.PORT, '0.0.0.0');
}

void main();
