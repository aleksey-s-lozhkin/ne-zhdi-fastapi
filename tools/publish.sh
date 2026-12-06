#!/bin/bash
# Публикация сайта курса «Не жди» в ветку gh-pages (то же, что делает GitHub Actions).
#
# Использование:
#   tools/publish.sh ["сообщение коммита"] [--no-check] [--force]
#
#   --no-check  пропустить tools/check.cjs (не публикуй сломанный сайт без причины)
#   --force     разрешить публикацию, даже если origin указывает не на ne-zhdi-fastapi
#
# Что требует:
#   • ne-zhdi-fastapi/ — отдельный git-репозиторий с origin на
#     github.com/aleksey-s-lozhkin/ne-zhdi-fastapi (check выйдет с подсказкой, если нет);
#   • site/ собран: есть index.html и проходит проверки.
#
# Публикует содержимое site/ в ветку gh-pages (orphan, force-push) и кладёт .nojekyll.
# Адрес после публикации: https://aleksey-s-lozhkin.github.io/ne-zhdi-fastapi/
#
# Код возврата: 0 — опубликовано; 1 — предпосылки не выполнены или push не прошёл.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"  # pwd -P: /tmp на macOS — симлинк
SITE="$ROOT/site"
REPO_SLUG="aleksey-s-lozhkin/ne-zhdi-fastapi"
REPO_URL="https://github.com/$REPO_SLUG.git"
PAGES_URL="https://aleksey-s-lozhkin.github.io/ne-zhdi-fastapi/"

MSG=""
RUN_CHECK=1
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --no-check) RUN_CHECK=0 ;;
    --force) FORCE=1 ;;
    -h|--help)
      sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) MSG="$arg" ;;
  esac
done
MSG="${MSG:-deploy: $(date '+%Y-%m-%d %H:%M')}"

cd "$ROOT"

die() {
  echo "✗ $*" >&2
  exit 1
}

# ---------- предпосылки: сайт ----------
[ -d "$SITE" ] || die "нет каталога site/ — сначала собери сайт"
[ -f "$SITE/index.html" ] || die "нет site/index.html — сайт ещё не собран"

# ---------- предпосылки: репозиторий ----------
TOPLEVEL="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$TOPLEVEL" ] || [ "$(cd "$TOPLEVEL" && pwd -P)" != "$ROOT" ]; then
  cat >&2 <<EOF
✗ $ROOT — не отдельный git-репозиторий (или внутри чужого: ${TOPLEVEL:-нет}).

Сайт курса публикуется в собственный репозиторий. Один раз выполни:
  cd "$ROOT"
  git init -b main
  git remote add origin $REPO_URL
  git add -A && git commit -m "init: курс «Не жди»"
  git push -u origin main

Если репозитория на GitHub ещё нет:
  gh repo create $REPO_SLUG --public --source . --push

Затем в настройках репозитория: Settings → Pages → Source: ветка gh-pages.
EOF
  exit 1
fi

ORIGIN="$(git remote get-url origin 2>/dev/null || true)"
if [ -z "$ORIGIN" ]; then
  die "у репозитория нет origin. Добавь: git remote add origin $REPO_URL"
fi
if [[ "$ORIGIN" != *"$REPO_SLUG"* ]] && [ "$FORCE" -ne 1 ]; then
  die "origin = $ORIGIN, а ожидается $REPO_SLUG.
Публикация остановлена, чтобы не затереть чужой репозиторий. Поправь origin:
  git remote set-url origin $REPO_URL
(или запусти с --force, если точно уверен)"
fi

git rev-parse --verify HEAD >/dev/null 2>&1 || die "в репозитории нет ни одного коммита — сначала закоммить README и site/"

# ---------- проверка сайта перед публикацией ----------
if [ "$RUN_CHECK" -eq 1 ]; then
  NODE_BIN="$(command -v node || true)"
  [ -n "$NODE_BIN" ] || NODE_BIN="/opt/homebrew/bin/node"
  if [ -x "$NODE_BIN" ]; then
    echo "→ проверка сайта перед публикацией"
    if ! "$NODE_BIN" tools/check.cjs; then
      die "проверки не прошли — публикация остановлена.
Исправь ошибки или запусти с --no-check, если это осознанный черновик."
    fi
  else
    echo "⚠ node не найден — проверки пропущены (--no-check поведение)" >&2
  fi
fi

# ---------- сборка gh-pages во временном worktree ----------
TMP="$(mktemp -d)"
BRANCH="gh-pages-deploy-$$"

cleanup() {
  git -C "$ROOT" worktree remove "$TMP" --force >/dev/null 2>&1 || rm -rf "$TMP"
  git -C "$ROOT" branch -D "$BRANCH" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

git worktree add --detach "$TMP" >/dev/null
cd "$TMP"
# локальная ветка gh-pages может уже существовать — поэтому --orphan на временное имя
git checkout --orphan "$BRANCH" >/dev/null 2>&1
git rm -rf . >/dev/null 2>&1 || true

cp -R "$SITE/." .
touch .nojekyll

USER_NAME="$(git -C "$ROOT" config user.name 2>/dev/null || true)"
USER_EMAIL="$(git -C "$ROOT" config user.email 2>/dev/null || true)"
USER_NAME="${USER_NAME:-asl}"
USER_EMAIL="${USER_EMAIL:-alseksey.s.lozhkin@gmail.com}"

git add -A
git -c user.name="$USER_NAME" -c user.email="$USER_EMAIL" commit -q -m "$MSG"
git push --force origin "HEAD:refs/heads/gh-pages"

echo "✓ Опубликовано: $PAGES_URL"
echo "  (первый раз: Settings → Pages → Source: ветка gh-pages; обновление страницы через минуту)"
