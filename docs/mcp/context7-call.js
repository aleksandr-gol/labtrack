// Один вызов стороннего MCP-сервера Context7 (транспорт Streamable HTTP).
// Запуск: node docs/mcp/context7-call.js   (нужен Node.js 18+, ключ не нужен)
const SERVER = 'https://mcp.context7.com/mcp';
let sessionId = null;

async function rpc(id, method, params) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  const body = { jsonrpc: '2.0', method, params };
  if (id !== null) body.id = id; // без id — уведомление
  const res = await fetch(SERVER, { method: 'POST', headers, body: JSON.stringify(body) });
  sessionId = res.headers.get('mcp-session-id') || sessionId;
  const text = await res.text();
  const data = text.split('\n').find(l => l.startsWith('data:'));
  return data ? JSON.parse(data.slice(5)) : text ? JSON.parse(text) : null;
}

(async () => {
  const init = await rpc(1, 'initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'labtrack-check', version: '1.0' }
  });
  console.log('server:', init.result.serverInfo.name, init.result.serverInfo.version);
  await rpc(null, 'notifications/initialized', {});

  const tools = await rpc(2, 'tools/list', {});
  console.log('tools:', tools.result.tools.map(t => t.name).join(', '));

  const query = 'localStorage setItem QuotaExceededError storage limit and data persistence';
  const args = { libraryId: '/mdn/content', query };
  console.log('call: query-docs ' + JSON.stringify(args));
  const answer = await rpc(3, 'tools/call', { name: 'query-docs', arguments: args });
  console.log('result:');
  console.log(answer.result.content.map(c => c.text).join('\n'));
})();
