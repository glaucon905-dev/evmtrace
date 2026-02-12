# evmtrace

CLI to decode and visualize EVM transaction traces. Debug failed transactions, understand complex DeFi interactions, and analyze gas usage.

## Installation

```bash
npm install -g evmtrace
```

Or run directly:
```bash
npx evmtrace <txhash>
```

## Usage

```bash
# Trace a transaction
evmtrace 0x1234...abcd

# Use a specific chain
evmtrace 0x1234...abcd --chain polygon
evmtrace 0x1234...abcd --chain arbitrum

# Use a custom RPC (required for most traces)
evmtrace 0x1234...abcd --rpc https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY

# Limit call depth
evmtrace 0x1234...abcd --depth 3

# Summary only
evmtrace 0x1234...abcd --summary

# JSON output
evmtrace 0x1234...abcd --json

# Look up a selector
evmtrace lookup 0xa9059cbb

# Compare two transactions
evmtrace compare 0x1234...abcd 0x5678...efgh
```

## Features

- **Beautiful call trees** - See the full execution flow with color-coded call types
- **Automatic decoding** - Function selectors are resolved via 4byte.directory
- **Error decoding** - Revert reasons and panic codes are decoded automatically
- **Gas analysis** - See gas usage per call
- **Multi-chain support** - Mainnet, Polygon, Arbitrum, Optimism, Base

## Requirements

Your RPC endpoint must support `debug_traceTransaction` with the `callTracer`. Public RPCs typically don't support this. Use:

- [Alchemy](https://www.alchemy.com/) (recommended)
- [Infura](https://infura.io/)
- Your own archive node
- [QuickNode](https://www.quicknode.com/)

## Example Output

```
═══════════════════════════════════════════════════════════════
  EVM Transaction Trace
═══════════════════════════════════════════════════════════════

  Transaction: 0x1234...abcd
  Block:       18234567
  From:        0xDeaD...bEEF
  To:          0xCafe...bAbE
  Value:       1.0000 ETH
  Gas Used:    234.5K
  Status:      ✓ SUCCESS
  Total Calls: 12

───────────────────────────────────────────────────────────────
  Call Tree
───────────────────────────────────────────────────────────────

  └── CALL         0xCafe...bAbE swap() {1.0000 ETH} [234.5K gas]
      ├── STATICCALL 0x1111...2222 getReserves() [2.1K gas]
      ├── CALL       0x3333...4444 transfer() [45.2K gas]
      │   └── CALL       0x5555...6666 balanceOf() [1.2K gas]
      └── CALL       0x7777...8888 sync() [5.3K gas]

═══════════════════════════════════════════════════════════════
```

## Supported Chains

| Chain | Name |
|-------|------|
| Ethereum Mainnet | `mainnet` |
| Polygon | `polygon` |
| Arbitrum | `arbitrum` |
| Optimism | `optimism` |
| Base | `base` |

## License

MIT
