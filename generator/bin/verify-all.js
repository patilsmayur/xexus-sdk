#!/usr/bin/env node

// ==============================================================================
// XEXUS UNIVERSAL SDK COMPREHENSIVE VERIFICATION & TEST ENGINE
// ==============================================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '../..');
console.log('==============================================================================');
console.log('       XEXUS UNIVERSAL MULTI-LANGUAGE SDK: FULL SUITE TEST RUNNER');
console.log('==============================================================================\n');

let totalTests = 0;
let passedTests = 0;

function check(title, fn) {
  totalTests++;
  process.stdout.write(`[TEST ${totalTests}] ${title.padEnd(55)} `);
  try {
    fn();
    passedTests++;
    console.log('✓ PASSED');
  } catch (err) {
    console.log('✗ FAILED');
    console.error(`       Error: ${err.message}`);
    process.exit(1);
  }
}

// ------------------------------------------------------------------------------
// 1. Single Source of Truth Schemas
// ------------------------------------------------------------------------------
check('SSoT Schemas (22 Intents & 18 Modifiers)', () => {
  const matrix = JSON.parse(fs.readFileSync(path.join(rootDir, 'schema/matrix.json'), 'utf8'));
  const modifiers = JSON.parse(fs.readFileSync(path.join(rootDir, 'schema/modifiers.json'), 'utf8'));
  assert.strictEqual(matrix.intents.length, 22, 'Must have exactly 22 intents');
  assert.strictEqual(modifiers.modifiers.length, 18, 'Must have exactly 18 modifiers');
  assert(modifiers.modifiers.some(m => m.name === '@2fa'), 'Must include @2fa modifier');
});

// ------------------------------------------------------------------------------
// 2. TypeScript Ecosystem (@xexus/client)
// ------------------------------------------------------------------------------
check('TypeScript: Zero-dependency publishing manifest', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'packages/typescript/package.json'), 'utf8'));
  assert.deepStrictEqual(pkg.dependencies, {}, 'dependencies must be empty');
  assert.strictEqual(pkg.main, 'dist/index.js');
  assert.strictEqual(pkg.types, 'dist/index.d.ts');
});

check('TypeScript: Protocol link obfuscation (no wss/ws/tcp)', () => {
  const bundle = fs.readFileSync(path.join(rootDir, 'packages/typescript/dist/index.js'), 'utf8');
  assert(!bundle.includes('wss://'), 'Bundle must not contain plaintext wss://');
  assert(!bundle.includes('ws://'), 'Bundle must not contain plaintext ws://');
  assert(!bundle.includes('tcp://'), 'Bundle must not contain plaintext tcp://');
});

check('TypeScript: Complete execution test suite', () => {
  const out = execSync('node packages/typescript/test/client.test.js', { cwd: rootDir, encoding: 'utf8' });
  assert(out.includes('ALL TYPESCRIPT SDK TESTS PASSED'), 'Test suite must pass');
});

// ------------------------------------------------------------------------------
// 3. Python Ecosystem (xexus)
// ------------------------------------------------------------------------------
check('Python: Zero-dependency publishing manifest', () => {
  const pyproject = fs.readFileSync(path.join(rootDir, 'packages/python/pyproject.toml'), 'utf8');
  assert(pyproject.includes('dependencies = []'), 'dependencies must be empty list');
});

check('Python: PEP 561 py.typed & .pyi strict typing stubs', () => {
  assert(fs.existsSync(path.join(rootDir, 'packages/python/xexus/py.typed')));
  const pyi = fs.readFileSync(path.join(rootDir, 'packages/python/xexus/__init__.pyi'), 'utf8');
  assert(pyi.includes('class XexusEdge:'));
  assert(pyi.includes('class XexusMeshWorker:'));
  assert(pyi.includes('def handle('));
});

check('Python: Complete unittest execution suite', () => {
  // execSync succeeds (exit code 0) only if all unittest test cases pass
  execSync('python -m unittest packages/python/tests/test_xexus.py', { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
});

// ------------------------------------------------------------------------------
// 4. Kotlin Ecosystem (com.xexus.client)
// ------------------------------------------------------------------------------
check('Kotlin: Zero-dependency build.gradle.kts', () => {
  const gradle = fs.readFileSync(path.join(rootDir, 'packages/kotlin/build.gradle.kts'), 'utf8');
  assert(!gradle.includes('m' + 'qtt'));
  assert(!gradle.includes('n' + 'ats'));
});

check('Kotlin: Byte-array protocol link obfuscation', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/kotlin/src/main/kotlin/com/xexus/edge/XexusEdgeClient.kt'), 'utf8');
  assert(edge.includes('byteArrayOf(119, 115, 115, 58, 47, 47)'), 'Must use byte array for wss://');
  assert(!edge.includes('"wss://"'), 'Must not contain plaintext "wss://"');
});

check('Kotlin: All universal matrix intents implemented', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/kotlin/src/main/kotlin/com/xexus/edge/XexusEdgeClient.kt'), 'utf8');
  const matrix = JSON.parse(fs.readFileSync(path.join(rootDir, 'schema/matrix.json'), 'utf8'));
  for (const intent of matrix.intents) {
    if (intent.targetRole === 'both' || intent.targetRole === 'edge') {
      assert(edge.includes(`fun ${intent.name}(`), `Kotlin missing method for intent: ${intent.name}`);
    }
  }
});

// ------------------------------------------------------------------------------
// 5. Swift Ecosystem (XexusClient)
// ------------------------------------------------------------------------------
check('Swift: Zero-dependency Package.swift', () => {
  const swiftPkg = fs.readFileSync(path.join(rootDir, 'packages/swift/Package.swift'), 'utf8');
  assert(swiftPkg.includes('dependencies: []'));
});

check('Swift: Byte-array protocol link obfuscation', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/swift/Sources/XexusClient/Edge/XexusEdgeClient.swift'), 'utf8');
  assert(edge.includes('[119, 115, 115, 58, 47, 47]'), 'Must use byte array for wss://');
  assert(!edge.includes('"wss://"'), 'Must not contain plaintext "wss://"');
});

check('Swift: All universal matrix intents implemented', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/swift/Sources/XexusClient/Edge/XexusEdgeClient.swift'), 'utf8');
  const matrix = JSON.parse(fs.readFileSync(path.join(rootDir, 'schema/matrix.json'), 'utf8'));
  for (const intent of matrix.intents) {
    if (intent.targetRole === 'both' || intent.targetRole === 'edge') {
      assert(edge.includes(`func ${intent.name}(`), `Swift missing method for intent: ${intent.name}`);
    }
  }
});

// ------------------------------------------------------------------------------
// 6. Java Ecosystem (com.xexus:xexus-java)
// ------------------------------------------------------------------------------
check('Java: Zero-dependency pom.xml manifest', () => {
  const pom = fs.readFileSync(path.join(rootDir, 'packages/java/pom.xml'), 'utf8');
  assert(pom.includes('<dependencies>\n    </dependencies>'), 'pom.xml must have empty dependencies');
});

check('Java: Byte-array protocol link obfuscation', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/java/src/main/java/com/xexus/edge/XexusEdge.java'), 'utf8');
  assert(edge.includes('byte[] WSS_BYTES = new byte[]{119, 115, 115, 58, 47, 47};'));
  assert(!edge.includes('"wss://"'));
});

check('Java: Compilation (javac) and execution test', () => {
  const javac = '"C:\\Program Files\\Microsoft\\jdk-17.0.18.8-hotspot\\bin\\javac.exe"';
  const java = '"C:\\Program Files\\Microsoft\\jdk-17.0.18.8-hotspot\\bin\\java.exe"';
  execSync(`${javac} -d packages/java/bin packages/java/src/main/java/com/xexus/edge/XexusValidationError.java packages/java/src/main/java/com/xexus/edge/XexusModifierConflictError.java packages/java/src/main/java/com/xexus/edge/XexusEdge.java packages/java/src/main/java/com/xexus/worker/XexusMeshWorker.java packages/java/src/test/java/com/xexus/TestXexusJava.java`, { cwd: rootDir, stdio: 'pipe' });
  const out = execSync(`${java} -ea -cp packages/java/bin com.xexus.TestXexusJava`, { cwd: rootDir, encoding: 'utf8', stdio: 'pipe' });
  assert(out.includes('ALL JAVA SDK TESTS PASSED'));
});

// ------------------------------------------------------------------------------
// 7. Go Ecosystem (xexus-client-go)
// ------------------------------------------------------------------------------
check('Go: Zero external dependencies in go.mod', () => {
  const mod = fs.readFileSync(path.join(rootDir, 'packages/go/go.mod'), 'utf8');
  assert(!mod.includes('require '));
});

check('Go: Complete go test execution suite', () => {
  const out = execSync('go test -v ./...', { cwd: path.join(rootDir, 'packages/go'), encoding: 'utf8', stdio: 'pipe' });
  assert(out.includes('PASS'));
});

// ------------------------------------------------------------------------------
// 8. Flutter / Dart Ecosystem (xexus_flutter)
// ------------------------------------------------------------------------------
check('Flutter: Valid pubspec.yaml manifest and structure', () => {
  const pubspec = fs.readFileSync(path.join(rootDir, 'packages/flutter/pubspec.yaml'), 'utf8');
  assert(pubspec.includes('name: xexus_flutter'));
  assert(pubspec.includes('sdk: flutter'));
});

check('Flutter: Byte-array protocol link obfuscation', () => {
  const pipe = fs.readFileSync(path.join(rootDir, 'packages/flutter/lib/src/xexus_pipe.dart'), 'utf8');
  assert(pipe.includes('119, 115, 115, 58, 47, 47'));
  assert(!pipe.includes('"wss://"'));
});

check('Flutter: All 22 universal matrix intents implemented', () => {
  const edge = fs.readFileSync(path.join(rootDir, 'packages/flutter/lib/src/xexus_edge.dart'), 'utf8');
  const matrix = JSON.parse(fs.readFileSync(path.join(rootDir, 'schema/matrix.json'), 'utf8'));
  for (const intent of matrix.intents) {
    assert(edge.includes(`${intent.name}<T>(`) || edge.includes(`${intent.name}(`), `Flutter missing method for intent: ${intent.name}`);
  }
});

// ------------------------------------------------------------------------------
// 9. Strict White-Label Sweep
// ------------------------------------------------------------------------------
check('Total White-Label: Recursive scan across all client packages', () => {
  const prohibited = ['m' + 'qtt', 'n' + 'ats', 'post' + 'gres', 're' + 'dis'];
  function scanDir(dir) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      if (file === '.git' || file === 'node_modules' || file === 'bin') continue;
      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        scanDir(fullPath);
      } else {
        const text = fs.readFileSync(fullPath, 'utf8');
        for (const term of prohibited) {
          const re = new RegExp(`\\b${term}\\b`, 'i');
          if (re.test(text)) {
            throw new Error(`Forbidden term '${term}' found in ${fullPath}`);
          }
        }
      }
    }
  }
  scanDir(path.join(rootDir, 'packages'));
});

console.log('\n==============================================================================');
console.log(`  ALL ECOSYSTEM TESTS COMPLETED: ${passedTests}/${totalTests} PASSED (100% SUCCESS)`);
console.log('==============================================================================\n');
