#!/usr/bin/env node
/**
 * evmtrace - CLI to decode and visualize EVM transaction traces
 * 
 * Usage:
 *   evmtrace <txhash>                    # Trace a transaction
 *   evmtrace <txhash> --chain polygon    # Use a specific chain
 *   evmtrace <txhash> --rpc <url>        # Use a custom RPC
 *   evmtrace <txhash> --depth 3          # Limit call depth
 *   evmtrace <txhash> --json             # Output as JSON
 */

import { program } from 'commander';
import chalk from 'chalk';
import { traceTransaction } from './trace';
import { formatTrace, formatSummary, formatJson } from './format';
import { lookupSelector, KNOWN_SIGNATURES } from './decode';

// Package info
const VERSION = '1.0.0';

program
  .name('evmtrace')
  .description('CLI to decode and visualize EVM transaction traces')
  .version(VERSION);

// Main trace command
program
  .argument('[txhash]', 'Transaction hash to trace')
  .option('-c, --chain <chain>', 'Chain name (mainnet, polygon, arbitrum, optimism, base)', 'mainnet')
  .option('-r, --rpc <url>', 'Custom RPC URL (must support debug_traceTransaction)')
  .option('-d, --depth <n>', 'Maximum call depth to display', parseInt)
  .option('-s, --summary', 'Show only summary, not full tree')
  .option('-j, --json', 'Output as JSON')
  .option('-q, --quiet', 'Suppress banner')
  .action(async (txhash: string | undefined, options: {
    chain: string;
    rpc?: string;
    depth?: number;
    summary?: boolean;
    json?: boolean;
    quiet?: boolean;
  }) => {
    if (!txhash) {
      console.log(chalk.bold('\n  evmtrace') + chalk.gray(' - decode EVM transaction traces\n'));
      console.log(chalk.yellow('  Usage:'));
      console.log('    evmtrace <txhash>                    Trace a transaction');
      console.log('    evmtrace <txhash> --chain polygon    Use a specific chain');
      console.log('    evmtrace <txhash> --rpc <url>        Use a custom RPC');
      console.log('    evmtrace <txhash> --depth 3          Limit call depth');
      console.log('    evmtrace <txhash> --summary          Show summary only');
      console.log('    evmtrace <txhash> --json             Output as JSON');
      console.log('');
      console.log(chalk.yellow('  Chains:'));
      console.log('    mainnet, polygon, arbitrum, optimism, base');
      console.log('');
      console.log(chalk.yellow('  Examples:'));
      console.log('    evmtrace 0x1234...abcd');
      console.log('    evmtrace 0x1234...abcd --chain arbitrum --depth 2');
      console.log('    evmtrace 0x1234...abcd --rpc https://my-node.com');
      console.log('');
      console.log(chalk.gray('  Note: Requires RPC with debug_traceTransaction support.'));
      console.log(chalk.gray('  Public RPCs may not support tracing. Use Alchemy/Infura/your own node.'));
      console.log('');
      return;
    }
    
    // Validate tx hash
    if (!/^0x[a-fA-F0-9]{64}$/.test(txhash)) {
      console.error(chalk.red('Error: Invalid transaction hash'));
      process.exit(1);
    }
    
    if (!options.quiet && !options.json) {
      console.log(chalk.gray(`\nTracing ${txhash.slice(0, 10)}... on ${options.chain}...\n`));
    }
    
    try {
      const result = await traceTransaction(txhash, {
        chain: options.chain,
        rpc: options.rpc,
      });
      
      if (options.json) {
        console.log(formatJson(result));
      } else if (options.summary) {
        console.log(formatSummary(result));
      } else {
        console.log(formatTrace(result, { maxDepth: options.depth }));
      }
      
    } catch (error: any) {
      if (!options.json) {
        console.error(chalk.red(`\nError: ${error.message}\n`));
        
        if (error.message.includes('debug_traceTransaction')) {
          console.log(chalk.yellow('Tip: The RPC endpoint may not support debug_traceTransaction.'));
          console.log(chalk.yellow('Try using Alchemy, Infura, or your own archive node:'));
          console.log(chalk.gray('  evmtrace <txhash> --rpc https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY\n'));
        }
      } else {
        console.log(JSON.stringify({ error: error.message }));
      }
      process.exit(1);
    }
  });

// Lookup command for selectors
program
  .command('lookup <selector>')
  .description('Look up a function selector from 4byte.directory')
  .action(async (selector: string) => {
    const normalized = selector.toLowerCase().startsWith('0x') 
      ? selector.toLowerCase() 
      : `0x${selector.toLowerCase()}`;
    
    if (!/^0x[a-fA-F0-9]{8}$/.test(normalized)) {
      console.error(chalk.red('Error: Selector must be 4 bytes (8 hex chars)'));
      process.exit(1);
    }
    
    console.log(chalk.gray(`\nLooking up ${normalized}...\n`));
    
    // Check local first
    if (KNOWN_SIGNATURES[normalized]) {
      console.log(chalk.green('Found (local):'), KNOWN_SIGNATURES[normalized]);
    }
    
    // Try remote
    const sig = await lookupSelector(normalized);
    if (sig && sig !== KNOWN_SIGNATURES[normalized]) {
      console.log(chalk.green('Found (4byte):'), sig);
    } else if (!sig && !KNOWN_SIGNATURES[normalized]) {
      console.log(chalk.yellow('Not found in local cache or 4byte.directory'));
    }
    
    console.log('');
  });

// Compare command - compare two transactions
program
  .command('compare <txhash1> <txhash2>')
  .description('Compare two transaction traces')
  .option('-c, --chain <chain>', 'Chain name', 'mainnet')
  .option('-r, --rpc <url>', 'Custom RPC URL')
  .action(async (txhash1: string, txhash2: string, options: { chain: string; rpc?: string }) => {
    console.log(chalk.gray('\nFetching traces...\n'));
    
    try {
      const [trace1, trace2] = await Promise.all([
        traceTransaction(txhash1, options),
        traceTransaction(txhash2, options),
      ]);
      
      console.log(chalk.bold('Transaction 1:'));
      console.log(formatSummary(trace1));
      console.log('');
      console.log(chalk.bold('Transaction 2:'));
      console.log(formatSummary(trace2));
      console.log('');
      
      // Compare stats
      const gas1 = parseInt(trace1.gasUsed);
      const gas2 = parseInt(trace2.gasUsed);
      const gasDiff = gas2 - gas1;
      const gasPct = ((gasDiff / gas1) * 100).toFixed(2);
      
      console.log(chalk.bold('Comparison:'));
      console.log(`  Gas difference: ${gasDiff > 0 ? '+' : ''}${gasDiff.toLocaleString()} (${gasDiff > 0 ? '+' : ''}${gasPct}%)`);
      
    } catch (error: any) {
      console.error(chalk.red(`Error: ${error.message}`));
      process.exit(1);
    }
  });

program.parse();
