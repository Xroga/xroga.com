base='(version 1)(deny default)(allow process-fork)(allow process-exec)(allow sysctl-read)(allow file-read-metadata)(allow network*)(allow system-socket)(allow file-write* (literal "/dev/null"))'
try() { printf '%-22s ' "$1"; sandbox-exec -p "$base$2" /usr/bin/curl -sS -m 15 -o /dev/null https://example.com 2>&1 | head -1; echo " rc=${PIPESTATUS[0]}"; }
reads='(allow file-read* (literal "/") (literal "/etc") (literal "/var") (subpath "/usr") (subpath "/bin") (subpath "/System") (subpath "/Library") (subpath "/private/etc") (subpath "/private/var/db") (subpath "/dev"))'
which curl; /usr/bin/curl -V | head -1
try plain "$reads"
try allmach "$reads(allow mach-lookup)"
try allread "(allow file-read*)"
try both "(allow file-read*)(allow mach-lookup)"
try trustd+prefs "$reads(allow mach-lookup (global-name \"com.apple.trustd.agent\") (global-name \"com.apple.trustd\") (global-name \"com.apple.SecurityServer\"))(allow user-preference-read)(allow ipc-posix-shm)"
try allmach+shm "$reads(allow mach-lookup)(allow ipc-posix-shm)(allow user-preference-read)"
