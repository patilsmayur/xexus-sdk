// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "XexusClient",
    platforms: [.iOS(.v15), .macOS(.v12), .visionOS(.v1)],
    products: [
        .library(name: "XexusClient", targets: ["XexusClient"]),
    ],
    dependencies: [
        // Zero external protocol dependencies
    ],
    targets: [
        .target(name: "XexusClient", dependencies: []),
    ]
)
