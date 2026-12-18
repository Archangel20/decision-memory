/**
 * Forge implementation of the small "client" interface used by store.js.
 * Everything runs as the invoking user (asUser) so Confluence/Jira permissions are respected.
 * (scripts/liveClient.mjs implements the same interface with basic auth for local verification.)
 */
import api, { route } from '@forge/api';

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function json(res, what) {
  if (!res.ok) {
    const body = await res.text();
    console.error(`${what} failed: ${res.status} ${body.slice(0, 300)}`);
    throw new Error(`${what} failed with HTTP ${res.status}`);
  }
  return res.json();
}

export function createForgeClient() {
  const confluence = (r, init) => api.asUser().requestConfluence(r, init);
  return {
    confluence: {
      async search(cql, expand, start = 0, limit = 50) {
        const res = await confluence(
          route`/wiki/rest/api/content/search?cql=${cql}&expand=${expand}&start=${start}&limit=${limit}`,
          { headers: { Accept: 'application/json' } }
        );
        return json(res, 'Confluence content search');
      },
      async createPage(body) {
        const res = await confluence(route`/wiki/rest/api/content`, {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify(body),
        });
        return json(res, 'Confluence page create');
      },
      async updatePage(id, body) {
        const res = await confluence(route`/wiki/rest/api/content/${id}`, {
          method: 'PUT',
          headers: JSON_HEADERS,
          body: JSON.stringify(body),
        });
        return json(res, 'Confluence page update');
      },
      async firstSpaceKey() {
        const res = await confluence(route`/wiki/rest/api/space?type=global&limit=1`, {
          headers: { Accept: 'application/json' },
        });
        const data = await json(res, 'Confluence space lookup');
        return data.results?.[0]?.key || null;
      },
    },
    jira: {
      async getIssue(key) {
        const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary,description`, {
          headers: { Accept: 'application/json' },
        });
        return json(res, 'Jira issue read');
      },
    },
  };
}
