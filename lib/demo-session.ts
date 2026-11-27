const KEY = "collective-demo-session";

export function getDemoSessionId() {
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = window.crypto.randomUUID();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}
