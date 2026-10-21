// ==============================================================================
// XEXUS FLUTTER EXAMPLE APPLICATION (example/lib/main.dart)
// Demonstrates: Edge persistent stream, 22 Intents, 17 Modifiers, Live Streams
// ==============================================================================

import 'package:flutter/material.dart';
import 'package:xexus_flutter/xexus_flutter.dart';

void main() {
  runApp(const XexusDemoApp());
}

class XexusDemoApp extends StatelessWidget {
  const XexusDemoApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Xexus OS Flutter Demo',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: const Color(0xFF030712),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF06B6D4), // Cyan
          secondary: Color(0xFF10B981), // Emerald
          surface: Color(0xFF0F172A),
        ),
      ),
      home: const XexusDashboardScreen(),
    );
  }
}

class XexusDashboardScreen extends StatefulWidget {
  const XexusDashboardScreen({super.key});

  @override
  State<XexusDashboardScreen> createState() => _XexusDashboardScreenState();
}

class _XexusDashboardScreenState extends State<XexusDashboardScreen> {
  late final XexusEdge _edge;
  XexusStreamSubscription? _liveSub;

  final List<String> _logs = [];
  bool _isLoading = false;
  double _lastLatencyMs = 0.0;
  int _counter = 1;

  @override
  void initState() {
    super.initState();
    // Connects to Xexus Edge persistent streaming tunnel
    _edge = XexusEdge(endpoint: 'ws://155.248.219.168:80/edge/ws');

    // Subscribe to live telemetry pulse
    _liveSub = _edge.live('sys/telemetry', (payload) {
      if (mounted) {
        setState(() {
          _logs.insert(0, '[STREAM] Live Pulse: $payload');
          if (_logs.length > 50) _logs.removeLast();
        });
      }
    });
  }

  @override
  void dispose() {
    _liveSub?.cancel();
    _edge.dispose();
    super.dispose();
  }

  Future<void> _runPrimeBenchmark() async {
    setState(() => _isLoading = true);
    try {
      final receipt = await _edge.get(
        'math/prime_calculate',
        modifiers: const XexusModifiers(limit: 500, cache: 10),
      );

      setState(() {
        _lastLatencyMs = receipt.wireDurationMs;
        _logs.insert(0,
            '[XEXUS EDGE] get:math/prime_calculate → 200 OK | ${receipt.wireDurationMs.toStringAsFixed(2)}ms RTT');
      });
    } catch (e) {
      setState(() {
        _logs.insert(0, '[ERROR] Prime calculation failed: $e');
      });
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _createVaultRecord() async {
    setState(() => _isLoading = true);
    try {
      final receipt = await _edge.create(
        'vault/record/create',
        {
          'asset_name': 'Flutter Mobile Node #$_counter',
          'platform': 'Flutter/Dart',
          'tier': 'Enterprise Edge',
        },
        modifiers: XexusModifiers(
          safe: 'tx_flutter_$_counter',
          sync: true,
        ),
      );

      _counter++;
      setState(() {
        _lastLatencyMs = receipt.wireDurationMs;
        _logs.insert(0,
            '[XEXUS VAULT] create:vault/record/create → 201 CREATED | ${receipt.wireDurationMs.toStringAsFixed(2)}ms RTT');
      });
    } catch (e) {
      setState(() {
        _logs.insert(0, '[ERROR] Vault write failed: $e');
      });
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'XEXUS OS • FLUTTER EDGE CLIENT',
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.bold,
            letterSpacing: 1.2,
          ),
        ),
        backgroundColor: const Color(0xFF0F172A),
        actions: [
          StreamBuilder<bool>(
            stream: _edge.onConnectionChanged,
            initialData: _edge.isConnected,
            builder: (context, snapshot) {
              final connected = snapshot.data ?? false;
              return Padding(
                padding: const EdgeInsets.only(right: 16),
                child: Row(
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: connected ? Colors.emerald : Colors.red,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      connected ? 'STREAM ONLINE' : 'CONNECTING...',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                        color: connected ? Colors.greenAccent : Colors.redAccent,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Status Card
            Card(
              color: const Color(0xFF0F172A),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
                side: const BorderSide(color: Color(0xFF1E293B)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    _buildStatColumn('TUNNEL PROTOCOL', 'XexusSecurePipe (WSS)'),
                    _buildStatColumn(
                      'LAST WIRE RTT',
                      _lastLatencyMs > 0
                          ? '${_lastLatencyMs.toStringAsFixed(2)} ms'
                          : '-- ms',
                    ),
                    _buildStatColumn('MATRIX INTENTS', '22 Supported'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),

            // Action Buttons
            Row(
              children: [
                Expanded(
                  child: ElevatedButton(
                    onPressed: _isLoading ? null : _runPrimeBenchmark,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF06B6D4),
                      foregroundColor: Colors.black,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8),
                      ),
                    ),
                    child: const Text(
                      'RUN PRIME BENCHMARK',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 11),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    onPressed: _isLoading ? null : _createVaultRecord,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF10B981),
                      foregroundColor: Colors.black,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8),
                      ),
                    ),
                    child: const Text(
                      'WRITE TO VAULT',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 11),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            // Telemetry Terminal
            const Text(
              'REAL-TIME EDGE STREAM AUDIT LOGS',
              style: TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.bold,
                color: Colors.grey,
                letterSpacing: 1.1,
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFF020617),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFF1E293B)),
                ),
                child: _logs.isEmpty
                    ? const Center(
                        child: Text(
                          'No events logged yet. Tap a button above to execute.',
                          style: TextStyle(color: Colors.grey, fontSize: 12),
                        ),
                      )
                    : ListView.builder(
                        itemCount: _logs.length,
                        itemBuilder: (context, index) {
                          final log = _logs[index];
                          final isVault = log.contains('[XEXUS VAULT]');
                          final isEdge = log.contains('[XEXUS EDGE]');
                          final isStream = log.contains('[STREAM]');

                          Color textColor = Colors.white70;
                          if (isVault) textColor = Colors.greenAccent;
                          if (isEdge) textColor = Colors.cyanAccent;
                          if (isStream) textColor = Colors.amberAccent;

                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2.0),
                            child: Text(
                              log,
                              style: TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 11,
                                color: textColor,
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatColumn(String label, String value) {
    return Column(
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 9, color: Colors.grey),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.bold,
            color: Colors.white,
            fontFamily: 'monospace',
          ),
        ),
      ],
    );
  }
}
