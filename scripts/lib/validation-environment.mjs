// Publication tests use fixtures. They must not inherit deployment credentials,
// database URLs, Google resource selectors or GitHub workflow control files.
export function validationEnvironment(source = process.env) {
  return Object.fromEntries(Object.entries(source).filter(([key]) =>
    /^(PATH|PATHEXT|SYSTEMROOT|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LANG|LC_ALL|TZ|CI)$/i.test(key)));
}
