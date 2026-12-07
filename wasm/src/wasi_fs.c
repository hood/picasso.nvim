// Fills gaps in libuv-wasi, whose versions of these are ENOSYS stubs or subtly
// off (made weak by our patch, so these definitions win):
//   scandir/opendir/readdir   readdir(), glob(), runtimepath globbing (parser/*.so)
//   stat/lstat("")            ENOENT, not the cwd: else netrw thinks the unnamed
//                             startup buffer is a directory and takes it over
//   cwd/chdir/realpath        getcwd(), fnamemodify(':p'), resolve()
//
// Like the rest of libuv-wasi, everything runs synchronously and the callback,
// if any, fires before returning.
#define _POSIX_C_SOURCE 200809L

#include <dirent.h>
#include <errno.h>
#include <limits.h>
#include <sys/stat.h>
#include <unistd.h>
#include <stdlib.h>
#include <string.h>
#include <uv.h>

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

typedef struct {
  char **names;
  uv_dirent_type_t *types;
  int count;
  int pos;
} scandir_state;

static uv_dirent_type_t dirent_type(unsigned char t) {
  switch (t) {
    case DT_REG: return UV_DIRENT_FILE;
    case DT_DIR: return UV_DIRENT_DIR;
    case DT_LNK: return UV_DIRENT_LINK;
    case DT_FIFO: return UV_DIRENT_FIFO;
    case DT_SOCK: return UV_DIRENT_SOCKET;
    case DT_CHR: return UV_DIRENT_CHAR;
    case DT_BLK: return UV_DIRENT_BLOCK;
    default: return UV_DIRENT_UNKNOWN;
  }
}

static int skip(const char *name) {
  return strcmp(name, ".") == 0 || strcmp(name, "..") == 0;
}

static int finish(uv_fs_t *req, uv_fs_cb cb) {
  if (cb) cb(req);
  return cb ? 0 : (int)req->result;
}

static void reset(uv_fs_t *req, uv_loop_t *loop, uv_fs_type type, const char *path, uv_fs_cb cb) {
  req->fs_type = type;
  req->loop = loop ? loop : uv_default_loop();
  req->cb = cb;
  req->path = path;
  req->ptr = NULL;
  req->result = 0;
}

static void scandir_free(scandir_state *s) {
  if (!s) return;
  for (int i = 0; i < s->count; i++) free(s->names[i]);
  free(s->names);
  free(s->types);
  free(s);
}

int uv_fs_scandir(uv_loop_t *loop, uv_fs_t *req, const char *path, int flags, uv_fs_cb cb) {
  (void)flags;
  reset(req, loop, UV_FS_SCANDIR, path, cb);
  DIR *d = opendir(path);
  if (!d) {
    req->result = -errno;
    return finish(req, cb);
  }
  scandir_state *s = calloc(1, sizeof(*s));
  int cap = 0;
  struct dirent *e;
  while (s && (e = readdir(d)) != NULL) {
    if (skip(e->d_name)) continue;
    if (s->count == cap) {
      cap = cap ? cap * 2 : 32;
      char **names = realloc(s->names, cap * sizeof(*names));
      uv_dirent_type_t *types = realloc(s->types, cap * sizeof(*types));
      if (names) s->names = names;
      if (types) s->types = types;
      if (!names || !types) break;
    }
    s->names[s->count] = strdup(e->d_name);
    s->types[s->count] = dirent_type(e->d_type);
    s->count++;
  }
  closedir(d);
  if (!s) {
    req->result = UV_ENOMEM;
    return finish(req, cb);
  }
  req->ptr = s;
  req->result = s->count;
  return finish(req, cb);
}

int uv_fs_scandir_next(uv_fs_t *req, uv_dirent_t *ent) {
  scandir_state *s = req->ptr;
  if (!s || req->fs_type != UV_FS_SCANDIR || s->pos >= s->count) return UV_EOF;
  ent->name = s->names[s->pos];
  ent->type = s->types[s->pos];
  s->pos++;
  return 0;
}

int uv_fs_opendir(uv_loop_t *loop, uv_fs_t *req, const char *path, uv_fs_cb cb) {
  reset(req, loop, UV_FS_OPENDIR, path, cb);
  DIR *d = opendir(path);
  if (!d) {
    req->result = -errno;
    return finish(req, cb);
  }
  uv_dir_t *dir = calloc(1, sizeof(*dir));
  if (!dir) {
    closedir(d);
    req->result = UV_ENOMEM;
    return finish(req, cb);
  }
  dir->dir = d;
  req->ptr = dir;
  return finish(req, cb);
}

int uv_fs_readdir(uv_loop_t *loop, uv_fs_t *req, uv_dir_t *dir, uv_fs_cb cb) {
  reset(req, loop, UV_FS_READDIR, NULL, cb);
  if (!dir || !dir->dir || !dir->dirents) {
    req->result = UV_EINVAL;
    return finish(req, cb);
  }
  unsigned int n = 0;
  struct dirent *e;
  while (n < dir->nentries && (e = readdir(dir->dir)) != NULL) {
    if (skip(e->d_name)) continue;
    dir->dirents[n].name = strdup(e->d_name);
    dir->dirents[n].type = dirent_type(e->d_type);
    n++;
  }
  req->ptr = dir;
  req->result = n;
  return finish(req, cb);
}

int uv_fs_closedir(uv_loop_t *loop, uv_fs_t *req, uv_dir_t *dir, uv_fs_cb cb) {
  reset(req, loop, UV_FS_CLOSEDIR, NULL, cb);
  if (dir) {
    if (dir->dir) closedir(dir->dir);
    free(dir);
  }
  return finish(req, cb);
}

void uv_fs_req_cleanup(uv_fs_t *req) {
  if (!req) return;
  if (req->fs_type == UV_FS_SCANDIR) scandir_free(req->ptr);
  if (req->fs_type == UV_FS_REALPATH) free(req->ptr);
  if (req->fs_type == UV_FS_READDIR && req->ptr && req->result > 0) {
    uv_dir_t *dir = req->ptr;
    for (ssize_t i = 0; i < req->result; i++) free((char *)dir->dirents[i].name);
  }
  req->cb = NULL;
  req->path = NULL;
  req->ptr = NULL;
}

static void stat_to_uv(const struct stat *in, uv_stat_t *out) {
  memset(out, 0, sizeof(*out));
  out->st_dev = in->st_dev;
  out->st_mode = in->st_mode;
  out->st_nlink = in->st_nlink;
  out->st_uid = in->st_uid;
  out->st_gid = in->st_gid;
  out->st_rdev = in->st_rdev;
  out->st_ino = in->st_ino;
  out->st_size = in->st_size;
  out->st_blksize = in->st_blksize;
  out->st_blocks = in->st_blocks;
  out->st_atim.tv_sec = in->st_atim.tv_sec;
  out->st_atim.tv_nsec = in->st_atim.tv_nsec;
  out->st_mtim.tv_sec = in->st_mtim.tv_sec;
  out->st_mtim.tv_nsec = in->st_mtim.tv_nsec;
  out->st_ctim.tv_sec = in->st_ctim.tv_sec;
  out->st_ctim.tv_nsec = in->st_ctim.tv_nsec;
  out->st_birthtim = out->st_ctim;
}

static int do_stat(uv_loop_t *loop, uv_fs_t *req, uv_fs_type type, const char *path, uv_fs_cb cb) {
  reset(req, loop, type, path, cb);
  memset(&req->statbuf, 0, sizeof(req->statbuf));
  struct stat st;
  // wasi-libc resolves "" against the cwd instead of failing like POSIX
  if (!path || !*path) {
    req->result = UV_ENOENT;
  } else if (stat(path, &st) == 0) {
    stat_to_uv(&st, &req->statbuf);
    req->ptr = &req->statbuf;
  } else {
    req->result = -errno;
  }
  return finish(req, cb);
}

int uv_fs_stat(uv_loop_t *loop, uv_fs_t *req, const char *path, uv_fs_cb cb) {
  return do_stat(loop, req, UV_FS_STAT, path, cb);
}

// no symlinks in the in-memory FS
int uv_fs_lstat(uv_loop_t *loop, uv_fs_t *req, const char *path, uv_fs_cb cb) {
  return do_stat(loop, req, UV_FS_LSTAT, path, cb);
}

int uv_cwd(char *buffer, size_t *size) {
  if (!buffer || !size || *size == 0) return UV_EINVAL;
  if (!getcwd(buffer, *size)) return errno == ERANGE ? UV_ENOBUFS : -errno;
  *size = strlen(buffer);
  return 0;
}

int uv_chdir(const char *dir) {
  return chdir(dir) == 0 ? 0 : -errno;
}

// Lexical realpath: absolute-ize against cwd, fold "." and "..", then require
// the result to exist. Enough without symlinks.
int uv_fs_realpath(uv_loop_t *loop, uv_fs_t *req, const char *path, uv_fs_cb cb) {
  reset(req, loop, UV_FS_REALPATH, path, cb);
  char *buf = malloc(PATH_MAX);
  if (!buf) {
    req->result = UV_ENOMEM;
    return finish(req, cb);
  }
  size_t len = 0;
  if (path[0] != '/') {
    if (!getcwd(buf, PATH_MAX)) {
      req->result = -errno;
      free(buf);
      return finish(req, cb);
    }
    len = strlen(buf);
  }
  const char *p = path;
  while (*p) {
    while (*p == '/') p++;
    const char *seg = p;
    while (*p && *p != '/') p++;
    size_t n = (size_t)(p - seg);
    if (n == 0 || (n == 1 && seg[0] == '.')) continue;
    if (n == 2 && seg[0] == '.' && seg[1] == '.') {
      while (len > 0 && buf[len - 1] != '/') len--;
      if (len > 0) len--;
      continue;
    }
    if (len + 1 + n >= PATH_MAX) {
      req->result = UV_ENAMETOOLONG;
      free(buf);
      return finish(req, cb);
    }
    buf[len++] = '/';
    memcpy(buf + len, seg, n);
    len += n;
  }
  if (len == 0) buf[len++] = '/';
  buf[len] = '\0';
  struct stat st;
  if (stat(buf, &st) != 0) {
    req->result = -errno;
    free(buf);
  } else {
    req->ptr = buf;
  }
  return finish(req, cb);
}
