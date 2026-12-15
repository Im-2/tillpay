// Point the release build at our own keystore (read from env vars set by build-release.sh).
// `expo prebuild` regenerates app/android, so this runs before every release build. Idempotent.
const fs = require('fs')
const p = process.argv[2]
let s = fs.readFileSync(p, 'utf8')
if (s.includes('TILLPAY_RELEASE_STORE')) process.exit(0)
s = s.replace(
  '    signingConfigs {\n',
  `    signingConfigs {
        release {
            storeFile file(System.getenv('TILLPAY_RELEASE_STORE') ?: 'debug.keystore')
            storePassword System.getenv('TILLPAY_RELEASE_PASSWORD') ?: 'android'
            keyAlias System.getenv('TILLPAY_RELEASE_ALIAS') ?: 'androiddebugkey'
            keyPassword System.getenv('TILLPAY_RELEASE_PASSWORD') ?: 'android'
        }
`,
)
const i = s.indexOf('release {\n            // Caution')
const j = s.indexOf('signingConfig signingConfigs.debug', i)
if (i < 0 || j < 0) throw new Error('release buildType not found')
s = s.slice(0, j) + 'signingConfig signingConfigs.release' + s.slice(j + 'signingConfig signingConfigs.debug'.length)
fs.writeFileSync(p, s)
