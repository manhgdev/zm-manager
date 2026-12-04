plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val rawVersion = (System.getenv("ZM_APP_VERSION") ?: "1.0.0").trim().removePrefix("v").removePrefix("V")
val appVersionName = rawVersion.ifEmpty { "1.0.0" }
val semverParts = Regex("\\d+").findAll(appVersionName).map { it.value.toInt() }.toList()
val computedVersionCode = (semverParts.getOrElse(0) { 1 } * 10000) +
    (semverParts.getOrElse(1) { 0 } * 100) +
    (semverParts.getOrElse(2) { 0 })

android {
    namespace = "com.zm.manager"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.zm.manager"
        minSdk = 24
        targetSdk = 35
        versionCode = computedVersionCode.coerceAtLeast(1)
        versionName = appVersionName
    }

    signingConfigs {
        create("release") {
            val ksPath = System.getenv("ZM_KEYSTORE_PATH") ?: ""
            if (ksPath.isNotEmpty() && file(ksPath).exists()) {
                storeFile = file(ksPath)
                storePassword = System.getenv("ZM_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("ZM_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("ZM_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val ksPath = System.getenv("ZM_KEYSTORE_PATH") ?: ""
            signingConfig = if (ksPath.isNotEmpty() && file(ksPath).exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.biometric:biometric:1.1.0")
}
