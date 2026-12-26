# Casdoor tenant-06 native access build

Build against the sealed tenant-06 source and the matching application access overlay.
The checkout's default branch lacks the deployed employee, enterprise and application
policy components. Building this branch alone will drop those features.

The replay runs offline using an existing Go SDK with its populated module cache,
the sealed Vite dependency tree, Python 3 and installed Chrome. Set
`HOSTED_PLAYWRIGHT_PACKAGE` to an existing package.json that resolves
`@playwright/test`. An optional `IDC_GO_CACHE` seeds a local copy of the build cache.

```bash
bash web/ci/global-access/build.sh "$SEALED_TENANT_06" "$APPLICATION_ACCESS_OVERLAY" "$GO_SDK_ROOT" "$NEW_OUTPUT"
```

This script uses macOS copy-on-write copies. Supply an empty destination name on
the work volume. The build first verifies the two source manifests, reproduces the
deployed Go binary, then applies the local guard, runs Go regressions and type checks,
builds the production bundle and tests the original four edit routes with synthetic
responses. The Chrome test intercepts all page requests. It needs no live login.

The output contains `casdoor`, `build.tar.gz` with a complete `build/` tree,
`casdoor.sha256`, `build.tar.gz.sha256` and `native-web.sha256`.
The source-level additions live under `web/src/components/global-access` and
`web/src/backend/GlobalAccessBackend.ts`. The overlay script binds these to the
sealed native pages, preserves the enterprise and employee shell and removes
the legacy ad hoc role dialog. The frozen source manifest records the parallel
identity UI snapshot used for the member and permission components.

The provider gate must still verify the signed management request. Keep the
provider private and the generic public write routes closed. The Go guard also
requires the direct, active built-in service session for protected writes. Legacy
names are covered by reserving the identity organization. Spreadsheet import
cannot modify these records. Overlay deployment must omit the old single-file
PeopleAccessEntry asset override. The application registration desk expects the
same-origin native-only API. These local tests do not verify the production
gateway, real session, role store, tenant entitlement or telephone service.

## Native administrator sign-in

Build the provider, web UI, delegation server and application registration service
as one release. The [native login patch](go-admin-auth/README.md) and
`admin-ui/overlay.py` keep the existing login and MFA pages. The server flag
`CASDOOR_IDC_CENTER_ADMIN_LOGIN_ENABLED` defaults to false. Only literal
`true` enables the previous administrator sign-in, which requires a bound TOTP.
The UI reads the server choice from the existing default-application response.
The legacy URL leads to `/login/identity` by default.

Native authentication follows Casdoor. Its management evidence is separate
from fresh password and TOTP verification. Changing the switch requires a
provider restart and a new login. No account or MFA migration is necessary.
