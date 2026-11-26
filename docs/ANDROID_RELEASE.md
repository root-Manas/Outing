# Publish an Android release

The private source repository is root-Manas/Outing. The public root-Manas/Outing-releases repository contains downloadable binaries. The landing page at https://outing-woad.vercel.app/download follows the latest stable release when its tag and APK version agree.

1. Increment the three-part version in package.json. Gradle reads it for the Android version name and code. Run the app and backend checks. Push the tested source to main.
2. In the Android directory, set APP_ENV=production and OUTING_UNSIGNED_APK=1. With the production mobile configuration available to Metro, run gradlew :app:assembleRelease --build-cache. Use the universal app-release-unsigned.apk from app/build/outputs/apk/release. Compute its SHA-256 and copy it to a temporary directory as candidate.apk.
3. In the private repository, publish candidate.apk as a prerelease tagged candidate-vX.Y.Z targeting the exact main commit. Dispatch sign-android.yml on main with the lowercase SHA-256 as its sha256 input. The workflow checks the tag, package name, version, digest and signing identity. A blank digest checks the certificate alone.
4. Download the signed-apk artifact from that workflow run. Use apksigner verify --print-certs to verify the release fingerprint against the trusted certificate configured for Android App Links. Publish Outing-X.Y.Z.apk in the public release repository as a stable vX.Y.Z release marked latest. Never replace a previously released APK with a different binary of the same version.
5. Download the artifact anonymously via the website and compare its SHA-256 to the signed original. The website refreshes the GitHub redirect within its cache window. Publishing leaves connected phones untouched.

The production GitHub environment holds ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD. Keep the private signing key and recoverable password backed up securely. Future APKs need the same certificate for in-place updates. For the first switch from a debug build, Android requires removing that build before installing the public APK. This clears its local data.
