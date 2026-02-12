/**
 * Core transaction tracing logic using raw JSON-RPC
 */

import { lookupSelector, decodeError } from './decode';

// Default RPC endpoints
const DEFAULT_RPCS: Record<string, string> = {
  mainnet: 'https://eth.llamarpc.com',
  polygon: 'https://polygon.llamarpc.com',
  arbitrum: 'https://arbitrum.llamarpc.com',
  optimism: 'https://optimism.llamarpc.com',
  base: 'https://base.llamarpc.com',
};

export interface CallFrame {
  type: 'CALL' | 'STATICCALL' | 'DELEGATECALL' | 'CREATE' | 'CREATE2' | 'SELFDESTRUCT';
  from: string;
  to: string;
  value?: string;
  gas?: string;
  gasUsed?: string;
  input?: string;
  output?: string;
  error?: string;
  revertReason?: string;
  calls?: CallFrame[];
}

export interface DecodedCall {
  type: string;
  from: string;
  to: string;
  value: string;
  selector: string;
  signature: string | null;
  input: string;
  output: string;
  error: string | null;
  gasUsed: string;
  depth: number;
  calls: DecodedCall[];
}

export interface TraceResult {
  txHash: string;
  success: boolean;
  from: string;
  to: string;
  value: string;
  gasUsed: string;
  blockNumber: number;
  root: DecodedCall;
}

/**
 * Make a JSON-RPC call
 */
async function rpcCall(rpcUrl: string, method: string, params: any[]): Promise<any> {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  });
  
  const data = await response.json();
  
  if (data.error) {
    throw new Error(`RPC error: ${data.error.message || JSON.stringify(data.error)}`);
  }
  
  return data.result;
}

/**
 * Fetch transaction trace using debug_traceTransaction
 */
async function fetchTrace(rpcUrl: string, txHash: string): Promise<CallFrame> {
  return await rpcCall(rpcUrl, 'debug_traceTransaction', [txHash, { tracer: 'callTracer' }]);
}

/**
 * Fetch transaction receipt
 */
async function fetchReceipt(rpcUrl: string, txHash: string): Promise<{
  success: boolean;
  gasUsed: string;
  blockNumber: number;
}> {
  const receipt = await rpcCall(rpcUrl, 'eth_getTransactionReceipt', [txHash]);
  
  if (!receipt) {
    throw new Error('Transaction not found');
  }
  
  return {
    success: receipt.status === '0x1',
    gasUsed: parseInt(receipt.gasUsed, 16).toString(),
    blockNumber: parseInt(receipt.blockNumber, 16),
  };
}

/**
 * Fetch transaction details
 */
async function fetchTransaction(rpcUrl: string, txHash: string): Promise<{
  from: string;
  to: string;
  value: string;
}> {
  const tx = await rpcCall(rpcUrl, 'eth_getTransactionByHash', [txHash]);
  
  if (!tx) {
    throw new Error('Transaction not found');
  }
  
  return {
    from: tx.from,
    to: tx.to || '0x',
    value: BigInt(tx.value || '0x0').toString(),
  };
}

/**
 * Process a call frame into a decoded call
 */
async function processFrame(frame: CallFrame, depth: number = 0): Promise<DecodedCall> {
  const input = frame.input || '0x';
  const selector = input.length >= 10 ? input.slice(0, 10) : '0x';
  
  // Look up signature
  let signature: string | null = null;
  if (selector.length === 10 && selector !== '0x') {
    signature = await lookupSelector(selector);
  }
  
  // Process error
  let error: string | null = null;
  if (frame.error) {
    error = frame.error;
    if (frame.output && frame.output !== '0x') {
      error = decodeError(frame.output);
    }
  }
  
  // Process child calls
  const calls: DecodedCall[] = [];
  if (frame.calls) {
    for (const child of frame.calls) {
      calls.push(await processFrame(child, depth + 1));
    }
  }
  
  // Parse gas
  let gasUsed = '0';
  if (frame.gasUsed) {
    if (frame.gasUsed.startsWith('0x')) {
      gasUsed = parseInt(frame.gasUsed, 16).toString();
    } else {
      gasUsed = frame.gasUsed;
    }
  }
  
  // Parse value
  let value = '0';
  if (frame.value) {
    if (frame.value.startsWith('0x')) {
      value = BigInt(frame.value).toString();
    } else {
      value = frame.value;
    }
  }
  
  return {
    type: frame.type,
    from: frame.from,
    to: frame.to || '(created)',
    value,
    selector,
    signature,
    input,
    output: frame.output || '0x',
    error,
    gasUsed,
    depth,
    calls,
  };
}

/**
 * Trace a transaction
 */
export async function traceTransaction(
  txHash: string,
  options: {
    rpc?: string;
    chain?: string;
  } = {}
): Promise<TraceResult> {
  const chain = options.chain || 'mainnet';
  const rpcUrl = options.rpc || DEFAULT_RPCS[chain] || DEFAULT_RPCS.mainnet;
  
  // Fetch tx info and trace in parallel
  const [txInfo, receipt, trace] = await Promise.all([
    fetchTransaction(rpcUrl, txHash),
    fetchReceipt(rpcUrl, txHash),
    fetchTrace(rpcUrl, txHash),
  ]);
  
  // Process the trace
  const root = await processFrame(trace);
  
  return {
    txHash,
    success: receipt.success,
    from: txInfo.from,
    to: txInfo.to,
    value: txInfo.value,
    gasUsed: receipt.gasUsed,
    blockNumber: receipt.blockNumber,
    root,
  };
}

/**
 * Count total calls in trace
 */
export function countCalls(call: DecodedCall): number {
  let count = 1;
  for (const child of call.calls) {
    count += countCalls(child);
  }
  return count;
}

/**
 * Find all failed calls
 */
export function findFailedCalls(call: DecodedCall, path: string[] = []): Array<{call: DecodedCall, path: string[]}> {
  const failed: Array<{call: DecodedCall, path: string[]}> = [];
  
  if (call.error) {
    failed.push({ call, path });
  }
  
  for (let i = 0; i < call.calls.length; i++) {
    const childPath = [...path, `[${i}]`];
    failed.push(...findFailedCalls(call.calls[i], childPath));
  }
  
  return failed;
}
