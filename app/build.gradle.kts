plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.lumiere.skincare"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.lumiere.skincare"
        minSdk = 26
        targetSdk = 35
        versionCode = 22
        versionName = "22.0"
    }

    signingConfigs {
        getByName("debug") {
            if (file("lumiere.keystore").exists()) {
                storeFile = file("lumiere.keystore")
                storePassword = "lumiere123"
                keyAlias = "lumiere"
                keyPassword = "lumiere123"
            }
        }
    }

    androidResources {
        noCompress += listOf("mp4", "webm")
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
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime-ktx:2.10.0")

    // Firebase Auth, Firestore Cloud Sync & Google Sign-In
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-auth-ktx")
    implementation("com.google.firebase:firebase-firestore-ktx")
    implementation("com.google.android.gms:play-services-auth:21.3.0")
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}
