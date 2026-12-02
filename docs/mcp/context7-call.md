# Вызов стороннего MCP-сервера Context7

Дата: 03.12.2026
Сервер: Context7 4.9.2, https://mcp.context7.com/mcp (Streamable HTTP, без ключа)
Клиент: скрипт docs/mcp/context7-call.js (initialize → tools/list → tools/call)

## tools/list
resolve-library-id (libraryName, query), query-docs (libraryId, query, language, version)

## tools/call
```json
{"name":"query-docs","arguments":{"libraryId":"/mdn/content","query":"localStorage setItem QuotaExceededError storage limit and data persistence"}}
```

## Ответ сервера (полностью)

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

### window.localStorage

Source: https://github.com/mdn/content/blob/main/files/en-us/web/api/window/localstorage/index.md

Accesses a Storage object for the current Document's origin. Data stored persists across browser sessions and has no expiration time.

```APIDOC
## window.localStorage

### Description
The `localStorage` read-only property of the `Window` interface returns a `Storage` object for accessing the current origin's local storage space. Data stored in `localStorage` has no expiration time and persists across browser sessions.

### Syntax
```js
const storage = window.localStorage;
```

### Value
A `Storage` object which can be used to access the current origin's local storage space. Keys and values are stored in the UTF-16 string format.

### Exceptions
- **SecurityError** (`DOMException`): Thrown if the origin is not a valid scheme/host/port tuple (e.g., using `file:` or `data:` schemes), or if the request violates a policy decision (e.g., the browser is configured to block data persistence or cookies).

### Usage Examples

#### Adding or updating an item
```js
localStorage.setItem("myCat", "Tom");
```

#### Reading an item
```js
const cat = localStorage.getItem("myCat");
```

#### Removing an item
```js
localStorage.removeItem("myCat");
```

#### Clearing all items
```js
localStorage.clear();
```
```
