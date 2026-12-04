#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "xcodegen not found. Install via: brew install xcodegen" >&2
  exit 1
fi

VER="${ZM_APP_VERSION:-1.0.0}"
VER="${VER#v}"
sed -i.bak "s/MARKETING_VERSION: \".*\"/MARKETING_VERSION: \"${VER}\"/" project.yml && rm -f project.yml.bak

xcodegen generate
rm -rf build Payload ZM-Manager-iOS-unsigned.ipa

xcodebuild \
  -project ZMManager.xcodeproj \
  -scheme ZMManager \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGN_IDENTITY="" \
  AD_HOC_CODE_SIGNING_ALLOWED=YES

APP_PATH="build/Build/Products/Release-iphoneos/ZMManager.app"
mkdir -p Payload
cp -R "$APP_PATH" Payload/
zip -qry ZM-Manager-iOS-unsigned.ipa Payload
rm -rf Payload
echo "Built mobile/ios/ZM-Manager-iOS-unsigned.ipa"
