#!/usr/bin/env bash
set -euo pipefail

release_branch=release/production
manifest=.github/release-candidate
migration_label=migration
release_label=release

: "${GH_TOKEN:?Set GH_TOKEN to the sonory-release app token}"
gh auth setup-git
git fetch origin main --tags
base=$(git rev-parse FETCH_HEAD)
if ! git merge-base --is-ancestor "$GITHUB_SHA" "$base"; then
   echo "::error::Staged commit is no longer in main history."
   exit 1
fi

tag="release-$GITHUB_SHA"
if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
   exit 0
fi

body=$(mktemp)
previous_tag=$(gh release list --repo "$GITHUB_REPOSITORY" --exclude-drafts --exclude-pre-releases \
   --limit 1 --json tagName --jq '.[0].tagName // ""')
range=$GITHUB_SHA
if [[ -n "$previous_tag" ]]; then
   if ! git merge-base --is-ancestor "$previous_tag" "$GITHUB_SHA"; then
      echo "The candidate precedes the last published release."
      exit 0
   fi
   range="$previous_tag..$GITHUB_SHA"
   migrations=$(git diff --name-only "$previous_tag" "$GITHUB_SHA" -- apps/api/migrations/)
else
   migrations=$(git ls-tree -r --name-only "$GITHUB_SHA" -- apps/api/migrations/)
fi
{
   printf '対象コミット https://github.com/%s/commit/%s\n\n' "$GITHUB_REPOSITORY" "$GITHUB_SHA"
   printf '## マージ前の確認\n\n'
   printf '%s\n' '- [ ] [ステージングで動作を確認](https://s-stg.ojoxux.com)'
   if [[ -n "$migrations" ]]; then
      printf '%s\n' '- [ ] マージ後に本番 D1 へ自動適用する SQL を確認'
   fi
   printf '\n'
   printf '## 変更一覧\n\n'
   git log --first-parent --format='- %s (%h)' "$range" -- . ":(exclude)$manifest"
   printf '\n## D1 マイグレーション\n\n'
   printf '%s\n' "${migrations:-変更なし}"
} > "$body"

remote_head=$(git ls-remote --heads origin "refs/heads/$release_branch" | cut -f1)
if [[ -n "$remote_head" ]]; then
   git fetch origin "$remote_head"
   previous_candidate=$(git show "$remote_head:$manifest")
   if [[ "$previous_candidate" != "$GITHUB_SHA" ]] &&
      git merge-base --is-ancestor "$GITHUB_SHA" "$previous_candidate"; then
      echo "The Release PR branch already has a newer staged candidate."
      exit 0
   fi
fi
git switch --detach "$base"
mkdir -p .github
printf '%s\n' "$GITHUB_SHA" > "$manifest"
git add -- "$manifest"
if git diff --cached --quiet; then
   exit 0
fi

git -c user.name='Sonory Release' -c user.email='release@users.noreply.github.com' \
   commit -m "chore: prepare release ${GITHUB_SHA:0:12}"
git push --force-with-lease="refs/heads/$release_branch:$remote_head" \
   origin "HEAD:refs/heads/$release_branch"

title="Release $(TZ=Asia/Tokyo date '+%Y-%m-%d %H:%M:%S') +09:00"
pr_info=$(gh pr list --repo "$GITHUB_REPOSITORY" --base main --head "$release_branch" \
   --state open --json number,labels)
pr=$(jq -r '.[0].number // ""' <<< "$pr_info")
ensure_label() {
   if ! gh api "repos/$GITHUB_REPOSITORY/labels/$1" --silent; then
      gh label create "$1" --repo "$GITHUB_REPOSITORY" --color "$2" --description "$3"
   fi
}
ensure_label "$release_label" 0E8A16 'Release PR to production'
label_args=()
if [[ -n "$migrations" ]]; then
   ensure_label "$migration_label" FBCA04 'Release includes D1 migrations'
   label_args=(--label "$migration_label")
elif jq -e --arg label "$migration_label" 'any(.[0].labels[]?; .name == $label)' <<< "$pr_info" >/dev/null; then
   label_args=(--remove-label "$migration_label")
fi

if [[ -n "$pr" ]]; then
   if [[ -n "$migrations" ]]; then
      label_args=(--add-label "$migration_label")
   fi
   gh pr edit "$pr" --repo "$GITHUB_REPOSITORY" --title "$title" --body-file "$body" \
      --add-label "$release_label" "${label_args[@]}"
else
   gh pr create --repo "$GITHUB_REPOSITORY" --base main --head "$release_branch" \
      --title "$title" --body-file "$body" --label "$release_label" "${label_args[@]}"
fi
