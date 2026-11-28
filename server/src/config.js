import { randomBytes } from 'node:crypto';

export const repoPattern = /^[A-Za-z0-9][\w-]*\/[A-Za-z0-9][\w.-]*$/;

export function loadConfig(env = process.env) {
  const demo = env.AGENTGUARD_MODE !== 'live';
  const config = {
    demo, seed: demo && env.SANDBOX_SEED !== 'false', port: Number(env.PORT ?? 4173), host: env.HOST ?? (demo ? '127.0.0.1' : '0.0.0.0'),
    file: demo ? (env.SANDBOX_FILE ?? '.data/sandbox.json') : null,
    mongoUri: demo ? null : env.MONGO_URI,
    jwtSecret: demo ? (env.JWT_SECRET || randomBytes(32).toString('hex')) : env.JWT_SECRET,
    openaiKey: env.OPENAI_API_KEY, openaiModel: env.OPENAI_MODEL ?? 'gpt-4o-mini',
    githubToken: env.GITHUB_TOKEN, repository: demo ? 'agentguard/demo-repo' : env.GITHUB_REPOSITORY?.toLowerCase(),
    adminEmail: env.ADMIN_EMAIL?.toLowerCase(), adminPassword: env.ADMIN_PASSWORD,
    clientOrigin: env.CLIENT_ORIGIN,
  };
  if (!demo) {
    const required = {
      MONGO_URI: config.mongoUri, JWT_SECRET: config.jwtSecret?.length >= 32,
      GITHUB_TOKEN: config.githubToken, GITHUB_REPOSITORY: repoPattern.test(config.repository ?? ''),
      OPENAI_API_KEY: config.openaiKey, ADMIN_EMAIL: config.adminEmail,
      ADMIN_PASSWORD: config.adminPassword?.length >= 12 && Buffer.byteLength(config.adminPassword) <= 72,
    };
    const missing = Object.keys(required).filter(key => !required[key]);
    if (missing.length) throw new Error('Live setup requires valid values for ' + missing.join(', ') + '.');
  }
  return config;
}
