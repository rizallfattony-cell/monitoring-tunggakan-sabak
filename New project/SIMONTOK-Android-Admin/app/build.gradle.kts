plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
}

android {
    namespace = "com.sabak.simontok"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.sabak.simontok"
        minSdk = 23
        targetSdk = 35
        versionCode = 25
        versionName = "1.7.15"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "SUPABASE_URL", "\"https://qkruxwirngbiscxdyjgc.supabase.co\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"sb_publishable_EhRAUVuv6NVpzUOcId1J9w_H-gmJ6Bq\"")
        buildConfigField("String", "USERNAME_EMAIL_DOMAIN", "\"simontok.local\"")
        buildConfigField("String", "OFFLINE_SNAPSHOT_URL", "\"https://monalisa-offline-snapshot.peli-sabak-rizal-2026.workers.dev\"")
        buildConfigField("String", "TITIK_METER_URL", "\"https://fhallhlorzhqejkycdnu.supabase.co\"")
        buildConfigField("String", "TITIK_METER_ANON_KEY", "\"sb_publishable_nf3jkHqXBejBjnZbkrmf8g_NJvlV4Yo\"")
    }

    buildFeatures {
        compose = true
        buildConfig = true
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
    implementation(platform("com.google.firebase:firebase-bom:34.9.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:2024.12.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
