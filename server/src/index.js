import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const { app, store } = await createApp(config);
const server = app.listen(config.port, config.host, () => {
  console.log('AgentGuard ' + (config.demo ? 'sandbox' : 'live') + ' · http://' + config.host + ':' + config.port);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await store.close();
    process.exitCode = 0;
  }));
}
