ci_step_timer_start() {
  CI_STEP_TIMER_LABEL="$1"
  CI_STEP_TIMER_START=$SECONDS
  trap 'ci_step_timer_finish' EXIT
}

ci_step_timer_finish() {
  local status=$?
  trap - EXIT
  local elapsed=$((SECONDS - CI_STEP_TIMER_START))
  printf -- '- %s: %ss (exit %s)\n' "$CI_STEP_TIMER_LABEL" "$elapsed" "$status" >> "$GITHUB_STEP_SUMMARY"
  exit "$status"
}
