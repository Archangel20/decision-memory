/**
 * Basic-auth implementation of the store.js "client" interface, for verifying the logic against a real
 * site without deploying. Env: SITE, FORGE_EMAIL, FORGE_API_TOKEN (never printed).
 */
const SITE = (process.env.SITE || 'https://ademicdata.atlassian.net').replace(/\/$/, '');
const AUTH = Buffer.from(`${process.env.FORGE_EMAIL}:${process.env.FORGE_API_TOKEN}`).toString('base64');

export async function call(method, path, body) {
  const res = await fetch(SITE + path, {
    method,
    headers: { Authorization: `Basic ${AUTH}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? {} : res.json();
}

const q = encodeURIComponent;
export const liveClient = {
  confluence: {
    search: (cql, expand, start = 0, limit = 50) =>
      call('GET', `/wiki/rest/api/content/search?cql=${q(cql)}&expand=${q(expand)}&start=${start}&limit=${limit}`),
    createPage: (b) => call('POST', '/wiki/rest/api/content', b),
    updatePage: (id, b) => call('PUT', `/wiki/rest/api/content/${id}`, b),
    firstSpaceKey: async () => (await call('GET', '/wiki/rest/api/space?type=global&limit=1')).results?.[0]?.key,
  },
  jira: { getIssue: (key) => call('GET', `/rest/api/3/issue/${key}?fields=summary,description`) },
};
