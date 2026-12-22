pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    // Capacitor's own module declares its repositories, so prefer project repositories.
    repositoriesMode.set(RepositoriesMode.PREFER_PROJECT)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "YomuVerseAndroid"

include(":app")
include(":source-runtime")

// Capacitor's Android library ships inside the npm package. The path is resolved after
// `npm install` in web/; the app module only builds once that folder exists.
val capacitorAndroid = file("web/node_modules/@capacitor/android/capacitor")
if (capacitorAndroid.isDirectory) {
    include(":capacitor-android")
    project(":capacitor-android").projectDir = capacitorAndroid
}
