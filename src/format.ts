/**
 * Tree formatting and colorized output
 */

import chalk from 'chalk';
import { DecodedCall, TraceResult, countCalls, findFailedCalls } from './trace';
import { formatAddress, formatValue, formatGas } from './decode';

// Tree characters
const TREE = {
  pipe: '│',
  branch: '├──',
  corner: '└──',
  space: '   ',
};

/**
 * Format a function call for display
 */
function formatCall(call: DecodedCall): string {
  const parts: string[] = [];
  
  // Call type with color
  const typeColors: Record<string, (s: string) => string> = {
    'CALL': chalk.blue,
    'STATICCALL': chalk.cyan,
    'DELEGATECALL': chalk.magenta,
    'CREATE': chalk.green,
    'CREATE2': chalk.green,
  };
  const colorFn = typeColors[call.type] || chalk.white;
  parts.push(colorFn(call.type.padEnd(12)));
  
  // Target address
  parts.push(chalk.gray(formatAddress(call.to)));
  
  // Function signature or selector
  if (call.signature) {
    // Extract just function name
    const funcName = call.signature.split('(')[0];
    parts.push(chalk.yellow(funcName + '()'));
  } else if (call.selector && call.selector !== '0x') {
    parts.push(chalk.gray(call.selector));
  }
  
  // Value if present
  const valueStr = formatValue(call.value);
  if (valueStr) {
    parts.push(chalk.green(`{${valueStr}}`));
  }
  
  // Gas used
  const gasUsed = parseInt(call.gasUsed, 16) || parseInt(call.gasUsed, 10);
  if (gasUsed > 0) {
    parts.push(chalk.gray(`[${formatGas(gasUsed)} gas]`));
  }
  
  // Error indicator
  if (call.error) {
    parts.push(chalk.red('✗'));
  }
  
  return parts.join(' ');
}

/**
 * Render call tree recursively
 */
function renderTree(
  call: DecodedCall,
  prefix: string = '',
  isLast: boolean = true,
  options: { maxDepth?: number; showOutput?: boolean } = {}
): string[] {
  const lines: string[] = [];
  const maxDepth = options.maxDepth ?? Infinity;
  
  // Current line
  const connector = isLast ? TREE.corner : TREE.branch;
  const line = prefix + connector + ' ' + formatCall(call);
  lines.push(line);
  
  // Error details if present
  if (call.error) {
    const errorPrefix = prefix + (isLast ? TREE.space : TREE.pipe) + '  ';
    lines.push(errorPrefix + chalk.red(`└─ ${call.error}`));
  }
  
  // Children
  if (call.depth < maxDepth) {
    const childPrefix = prefix + (isLast ? TREE.space : TREE.pipe + '  ');
    for (let i = 0; i < call.calls.length; i++) {
      const child = call.calls[i];
      const childIsLast = i === call.calls.length - 1;
      lines.push(...renderTree(child, childPrefix, childIsLast, options));
    }
  } else if (call.calls.length > 0) {
    const childPrefix = prefix + (isLast ? TREE.space : TREE.pipe + '  ');
    lines.push(childPrefix + chalk.gray(`└─ ... ${call.calls.length} more calls`));
  }
  
  return lines;
}

/**
 * Format full trace result
 */
export function formatTrace(result: TraceResult, options: {
  maxDepth?: number;
  compact?: boolean;
  showOutput?: boolean;
} = {}): string {
  const lines: string[] = [];
  
  // Header
  lines.push('');
  lines.push(chalk.bold('═══════════════════════════════════════════════════════════════'));
  lines.push(chalk.bold('  EVM Transaction Trace'));
  lines.push(chalk.bold('═══════════════════════════════════════════════════════════════'));
  lines.push('');
  
  // Transaction info
  lines.push(chalk.gray('  Transaction: ') + chalk.white(result.txHash));
  lines.push(chalk.gray('  Block:       ') + chalk.white(result.blockNumber.toString()));
  lines.push(chalk.gray('  From:        ') + chalk.white(result.from));
  lines.push(chalk.gray('  To:          ') + chalk.white(result.to));
  
  const valueStr = formatValue(result.value);
  if (valueStr) {
    lines.push(chalk.gray('  Value:       ') + chalk.green(valueStr));
  }
  
  lines.push(chalk.gray('  Gas Used:    ') + chalk.white(formatGas(parseInt(result.gasUsed))));
  
  // Status
  const status = result.success
    ? chalk.green.bold('✓ SUCCESS')
    : chalk.red.bold('✗ FAILED');
  lines.push(chalk.gray('  Status:      ') + status);
  
  // Stats
  const totalCalls = countCalls(result.root);
  const failedCalls = findFailedCalls(result.root);
  lines.push(chalk.gray('  Total Calls: ') + chalk.white(totalCalls.toString()));
  if (failedCalls.length > 0) {
    lines.push(chalk.gray('  Failed:      ') + chalk.red(failedCalls.length.toString()));
  }
  
  lines.push('');
  lines.push(chalk.bold('───────────────────────────────────────────────────────────────'));
  lines.push(chalk.bold('  Call Tree'));
  lines.push(chalk.bold('───────────────────────────────────────────────────────────────'));
  lines.push('');
  
  // Call tree
  lines.push(...renderTree(result.root, '  ', true, options));
  
  lines.push('');
  lines.push(chalk.bold('═══════════════════════════════════════════════════════════════'));
  lines.push('');
  
  return lines.join('\n');
}

/**
 * Format just the summary
 */
export function formatSummary(result: TraceResult): string {
  const lines: string[] = [];
  
  const status = result.success ? chalk.green('✓') : chalk.red('✗');
  const totalCalls = countCalls(result.root);
  const failedCalls = findFailedCalls(result.root);
  
  lines.push(`${status} ${result.txHash.slice(0, 10)}... | Block ${result.blockNumber} | ${totalCalls} calls | ${formatGas(parseInt(result.gasUsed))} gas`);
  
  if (failedCalls.length > 0) {
    lines.push(chalk.red(`  └─ ${failedCalls.length} failed call(s)`));
    for (const { call } of failedCalls.slice(0, 3)) {
      const sig = call.signature ? call.signature.split('(')[0] : call.selector;
      lines.push(chalk.red(`     └─ ${formatAddress(call.to)}.${sig}: ${call.error}`));
    }
    if (failedCalls.length > 3) {
      lines.push(chalk.gray(`     └─ ... and ${failedCalls.length - 3} more`));
    }
  }
  
  return lines.join('\n');
}

/**
 * Format as JSON
 */
export function formatJson(result: TraceResult): string {
  return JSON.stringify(result, null, 2);
}
