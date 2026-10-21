plugins {
    kotlin("jvm") version "1.9.22"
}

group = "com.xexus"
version = "2.0.0"

repositories {
    mavenCentral()
}

dependencies {
    // Zero external protocol dependencies (Black Box Stealth Mandate)
    implementation(kotlin("stdlib"))
}
