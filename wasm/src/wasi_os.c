// OS queries libuv-wasi leaves as ENOSYS stubs (made weak by our patch).
// nvim's Lua runtime needs them: vim.fs reads uv.os_uname() at require time
// (editorconfig pulls it in on every BufFilePost), stdpath()/expand('~') use
// homedir/tmpdir, vim.env and $VAR expansion go through getenv/setenv.
#define _POSIX_C_SOURCE 200809L

#include <errno.h>
#include <stdlib.h>
#include <string.h>
#include <uv.h>

static int copy_out(const char *value, char *buffer, size_t *size) {
  size_t len = strlen(value);
  if (len + 1 > *size) {
    *size = len + 1;
    return UV_ENOBUFS;
  }
  memcpy(buffer, value, len + 1);
  *size = len;
  return 0;
}

int uv_os_uname(uv_utsname_t *buffer) {
  if (!buffer) return UV_EINVAL;
  memset(buffer, 0, sizeof(*buffer));
  strcpy(buffer->sysname, "WASI");
  strcpy(buffer->release, "0.1");
  strcpy(buffer->version, "picasso.nvim");
  strcpy(buffer->machine, "wasm32");
  return 0;
}

int uv_os_getenv(const char *name, char *buffer, size_t *size) {
  if (!name || !buffer || !size) return UV_EINVAL;
  const char *v = getenv(name);
  if (!v) return UV_ENOENT;
  return copy_out(v, buffer, size);
}

int uv_os_setenv(const char *name, const char *value) {
  if (!name || !value) return UV_EINVAL;
  return setenv(name, value, 1) == 0 ? 0 : -errno;
}

int uv_os_unsetenv(const char *name) {
  if (!name) return UV_EINVAL;
  return unsetenv(name) == 0 ? 0 : -errno;
}

int uv_os_homedir(char *buffer, size_t *size) {
  if (!buffer || !size) return UV_EINVAL;
  const char *v = getenv("HOME");
  return copy_out(v && *v ? v : "/", buffer, size);
}

int uv_os_tmpdir(char *buffer, size_t *size) {
  if (!buffer || !size) return UV_EINVAL;
  const char *v = getenv("TMPDIR");
  if (!v || !*v) v = "/tmp";
  // libuv strips a trailing slash
  char tmp[4096];
  size_t len = strlen(v);
  if (len >= sizeof(tmp)) return UV_ENAMETOOLONG;
  memcpy(tmp, v, len + 1);
  if (len > 1 && tmp[len - 1] == '/') tmp[len - 1] = '\0';
  return copy_out(tmp, buffer, size);
}

uv_pid_t uv_os_getpid(void) { return 1; }
uv_pid_t uv_os_getppid(void) { return 0; }

int uv_exepath(char *buffer, size_t *size) {
  if (!buffer || !size || *size == 0) return UV_EINVAL;
  int rc = copy_out("/nvim/bin/nvim", buffer, size);
  // uv_exepath truncates instead of failing
  if (rc == UV_ENOBUFS) {
    buffer[0] = '\0';
    *size = 0;
  }
  return 0;
}
