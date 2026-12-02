# Вызов стороннего MCP-сервера Context7

Дата последнего запуска: 03.12.2026 04:29
Сервер: Context7 4.9.2, https://mcp.context7.com/mcp (Streamable HTTP, без ключа)
Клиент: `node docs/mcp/context7-call.js` (initialize → tools/list → tools/call query-docs)
Скриншот: [docs/img/mcp-context7.png](../img/mcp-context7.png)

## Полный вывод

```text
$ node docs/mcp/context7-call.js
server: Context7 4.9.2
tools: resolve-library-id, query-docs
call: query-docs {"libraryId":"/mdn/content","query":"localStorage setItem QuotaExceededError storage limit and data persistence"}
result:
### setItem(keyName, keyValue)

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/storage/setitem/index.md

Sets or updates a key-value pair in the storage object. Storage only natively supports strings, so complex data types must be serialized (e.g., with JSON.stringify()). Throws QuotaExceededError if storage limits are exceeded.

```APIDOC
## setItem(keyName, keyValue)

### Description
Adds a key to the given `Storage` object with the specified value, or updates the value if the key already exists.

### Syntax
```javascript
setItem(keyName, keyValue)
```

### Parameters
- **keyName** (string) - A string containing the name of the key you want to create or update.
- **keyValue** (string) - A string containing the value you want to give the key you are creating or updating.

### Return Value
- **undefined** - None.

### Exceptions
- **QuotaExceededError** - Thrown if the storage runs out of disk quota or the user declined to grant more space.

### Example
```javascript
function populateStorage() {
  localStorage.setItem("bgcolor", "red");
  localStorage.setItem("font", "Helvetica");
  localStorage.setItem("image", "myCat.png");
}

// Storing objects as strings
const person = { name: "Alex" };
localStorage.setItem("user", JSON.stringify(person));
```
```

--------------------------------

### How much data can be stored? > Web Storage

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md

Web Storage, which can be accessed by using the {{domxref("Window.localStorage", "localStorage")}} and {{domxref("Window.sessionStorage", "sessionStorage")}} properties of the {{domxref("window")}} object, is limited to 10 MiB of data maximum on all browsers.

Browsers can store up to 5 MiB of local storage, and 5 MiB of session storage per origin.

Once this limit is reached, browsers throw a `QuotaExceededError` exception which should be handled by using a {{jsxref("Statements/try...catch","try...catch")}} block.

--------------------------------

### Storage: setItem() method > Syntax

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/storage/setitem/index.md

### Parameters

- `keyName`
  - : A string containing the name of the key you want to create/update.
- `keyValue`
  - : A string containing the value you want to give the key you are creating/updating.

### Return value

None ({{jsxref("undefined")}}).

### Exceptions

- {{domxref("QuotaExceededError")}}
  - : Thrown if the storage run out of disk quota or the user declined to grant you more space.

--------------------------------

### What happens when an origin fills its quota?

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/storage_api/storage_quotas_and_eviction_criteria/index.md

Attempting to store more than an origin's quota using IndexedDB, Cache, or OPFS, for example, fails with a `QuotaExceededError` exception.

Web developers should wrap JavaScript that writes to browser storage within {{jsxref("Statements/try...catch","try...catch")}} blocks. Freeing up space by deleting data before storing new data is also recommended.

--------------------------------

### QuotaExceededError.quota

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/quotaexceedederror/index.md

Returns the system-defined storage limit (in bytes) that was exceeded. This read-only property provides the quota value associated with the error.

```APIDOC
## QuotaExceededError.quota

### Description
Returns the system-defined storage limit (in bytes) that was exceeded.

### Method
Property (read-only)

### Endpoint
`quotaExceededError.quota`
```
```

## Что из этого сделали в ЛабТреке

- `setItem` бросает `QuotaExceededError` при переполнении (около 5 МиБ на сайт) — каждая запись в localStorage обёрнута в try/catch, пользователь видит сообщение, введённый текст не теряется.
- Доступ к `localStorage` может бросить `SecurityError` — тогда сервис работает в памяти и предупреждает, что данные не сохранятся.
