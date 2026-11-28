import { Octokit } from '@octokit/rest';

export const marker = key => '<!-- agentguard:' + key + ' -->';

export class IssueError extends Error {
  constructor(message, uncertain = false) {
    super(message);
    this.uncertain = uncertain;
  }
}

function normalize(issue) {
  return {
    number: issue.number, title: issue.title, body: issue.body ?? '', url: issue.html_url ?? null,
    state: issue.state, labels: issue.labels.map(label => label.name ?? label).sort(),
    comments: issue.comments, updatedAt: issue.updated_at,
  };
}

export function issueGateway(config, store) {
  if (config.demo) return {
    list: async repository => (await store.read()).issues.filter(issue => issue.repository === repository),
    async create(repository, proposal, key, scenario) {
      if (scenario === 'retry') throw new IssueError('Sandbox provider rejected the first request before accepting a write.');
      const issue = await store.change(state => {
        const number = (state.issues.at(-1)?.number ?? 0) + 1;
        const item = {
          id: String(number), number, repository, ...proposal, body: proposal.body + '\n\n' + marker(key),
          state: 'open', comments: 0, updatedAt: new Date().toISOString(), url: null,
        };
        state.issues.push(item);
        return item;
      });
      if (scenario === 'timeout') throw new IssueError('Sandbox provider accepted the issue, then timed out.', true);
      return issue;
    },
    async get(repository, number) {
      const issue = (await store.read()).issues.find(item => item.repository === repository && item.number === number);
      if (!issue) throw new IssueError('Issue was not found.');
      return issue;
    },
    close: (repository, number) => store.change(state => {
      const issue = state.issues.find(item => item.repository === repository && item.number === number);
      if (!issue) throw new IssueError('Issue was not found.');
      issue.state = 'closed';
      issue.updatedAt = new Date().toISOString();
      return issue;
    }),
  };

  const client = new Octokit({ auth: config.githubToken, request: { fetch: (url, options) => fetch(url, { ...options, redirect: 'error' }) } });
  const context = (repository, timeout = 12000) => {
    const [owner, repo] = repository.split('/');
    return { owner, repo, headers: { 'X-GitHub-Api-Version': '2022-11-28' }, request: { signal: AbortSignal.timeout(timeout), redirect: 'error' } };
  };

  async function call(operation, params, write = false) {
    try {
      const response = await operation(params);
      return response.data;
    } catch (error) {
      const status = error.status;
      const message = status ? 'GitHub returned HTTP ' + status + '.' : 'GitHub did not return a verifiable response.';
      throw new IssueError(message, write && (!status || status >= 500 || status === 408));
    }
  }

  return {
    async list(repository, createdSince) {
      const issues = [];
      for (let page = 1; page <= 10; page += 1) {
        const rows = await call(client.rest.issues.listForRepo, {
          ...context(repository, 5000), state: 'all', sort: 'created', direction: 'desc', per_page: 100, page,
        });
        issues.push(...rows.filter(row => !row.pull_request).map(normalize));
        if (!createdSince || rows.length < 100 || rows.at(-1).created_at < createdSince) return issues;
      }
      throw new IssueError('GitHub reconciliation exceeded the issue scan limit.');
    },
    async create(repository, proposal, key) {
      const labels = await call(client.rest.issues.listLabelsForRepo, { ...context(repository), per_page: 100 });
      const missing = proposal.labels.filter(label => !labels.some(item => item.name === label));
      if (missing.length) throw new IssueError('Configure these labels in GitHub before retrying: ' + missing.join(', ') + '.');
      return normalize(await call(client.rest.issues.create, {
        ...context(repository), ...proposal, body: proposal.body + '\n\n' + marker(key),
      }, true));
    },
    get: async (repository, issue_number) => normalize(await call(client.rest.issues.get, { ...context(repository), issue_number })),
    close: async (repository, issue_number) => normalize(await call(client.rest.issues.update, {
      ...context(repository), issue_number, state: 'closed',
    }, true)),
  };
}
