/**
 * Selector decoding and signature lookup
 */

// Common function signatures (expanded set)
const KNOWN_SIGNATURES: Record<string, string> = {
  // ERC20
  '0xa9059cbb': 'transfer(address,uint256)',
  '0x23b872dd': 'transferFrom(address,address,uint256)',
  '0x095ea7b3': 'approve(address,uint256)',
  '0x70a08231': 'balanceOf(address)',
  '0xdd62ed3e': 'allowance(address,address)',
  '0x18160ddd': 'totalSupply()',
  '0x313ce567': 'decimals()',
  '0x06fdde03': 'name()',
  '0x95d89b41': 'symbol()',
  
  // ERC721
  '0x42842e0e': 'safeTransferFrom(address,address,uint256)',
  '0xb88d4fde': 'safeTransferFrom(address,address,uint256,bytes)',
  '0x6352211e': 'ownerOf(uint256)',
  '0xe985e9c5': 'isApprovedForAll(address,address)',
  '0xa22cb465': 'setApprovalForAll(address,bool)',
  '0x081812fc': 'getApproved(uint256)',
  
  // Uniswap V2
  '0x022c0d9f': 'swap(uint256,uint256,address,bytes)',
  '0x0902f1ac': 'getReserves()',
  '0xd78ad95f': 'Swap(address,uint256,uint256,uint256,uint256,address)',
  '0xbc25cf77': 'skim(address)',
  '0xfff6cae9': 'sync()',
  
  // Uniswap V3
  '0x128acb08': 'swap(address,bool,int256,uint160,bytes)',
  '0x3850c7bd': 'slot0()',
  '0x1a686502': 'liquidity()',
  '0x5339c296': 'positions(bytes32)',
  '0xf3058399': 'tickSpacing()',
  
  // Common
  '0x8da5cb5b': 'owner()',
  '0xf2fde38b': 'transferOwnership(address)',
  '0x715018a6': 'renounceOwnership()',
  '0x5c975abb': 'paused()',
  '0x8456cb59': 'pause()',
  '0x3f4ba83a': 'unpause()',
  
  // Proxy patterns
  '0x4f1ef286': 'upgradeToAndCall(address,bytes)',
  '0x3659cfe6': 'upgradeTo(address)',
  '0x5c60da1b': 'implementation()',
  '0xf851a440': 'admin()',
  
  // Multicall
  '0xac9650d8': 'multicall(bytes[])',
  '0x5ae401dc': 'multicall(uint256,bytes[])',
  '0x1f0464d1': 'multicall(bytes32,bytes[])',
  
  // WETH
  '0xd0e30db0': 'deposit()',
  '0x2e1a7d4d': 'withdraw(uint256)',
  
  // Flashloans
  '0xab9c4b5d': 'flashLoan(address,address[],uint256[],uint256[],address,bytes,uint16)',
  '0x5cffe9de': 'flashLoan(address,address,uint256,bytes)',
  
  // Compound/Aave style
  '0xa0712d68': 'mint(uint256)',
  '0xdb006a75': 'redeem(uint256)',
  '0x0e752702': 'repayBorrow(uint256)',
  '0xc5ebeaec': 'borrow(uint256)',
  '0xe9c714f2': 'acceptAdmin()',
  
  // Gnosis Safe
  '0x6a761202': 'execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)',
  '0xd8d11f78': 'getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256)',
  '0xaffed0e0': 'nonce()',
  
  // Common errors
  '0x08c379a0': 'Error(string)',
  '0x4e487b71': 'Panic(uint256)',
};

// Cache for remote lookups
const signatureCache: Record<string, string> = { ...KNOWN_SIGNATURES };

/**
 * Look up a selector from 4byte.directory
 */
export async function lookupSelector(selector: string): Promise<string | null> {
  const normalized = selector.toLowerCase().startsWith('0x') 
    ? selector.toLowerCase() 
    : `0x${selector.toLowerCase()}`;
  
  // Check cache first
  if (signatureCache[normalized]) {
    return signatureCache[normalized];
  }
  
  try {
    const response = await fetch(
      `https://www.4byte.directory/api/v1/signatures/?hex_signature=${normalized}`
    );
    const data = await response.json();
    
    if (data.results && data.results.length > 0) {
      // Get the most popular (first) result
      const sig = data.results[0].text_signature;
      signatureCache[normalized] = sig;
      return sig;
    }
  } catch {
    // Silently fail, will return null
  }
  
  return null;
}

/**
 * Decode error data to human-readable string
 */
export function decodeError(data: string): string {
  if (!data || data === '0x') return 'Reverted without reason';
  
  const selector = data.slice(0, 10).toLowerCase();
  
  // Standard Error(string)
  if (selector === '0x08c379a0') {
    try {
      // Skip selector (4 bytes) + offset (32 bytes) + length position
      const hex = data.slice(10);
      const offset = parseInt(hex.slice(0, 64), 16);
      const length = parseInt(hex.slice(64, 128), 16);
      const stringHex = hex.slice(128, 128 + length * 2);
      const message = Buffer.from(stringHex, 'hex').toString('utf8');
      return `Error: "${message}"`;
    } catch {
      return `Error(string) - failed to decode`;
    }
  }
  
  // Panic(uint256)
  if (selector === '0x4e487b71') {
    try {
      const code = parseInt(data.slice(10, 74), 16);
      const panicCodes: Record<number, string> = {
        0x00: 'Generic compiler panic',
        0x01: 'Assert failed',
        0x11: 'Arithmetic overflow/underflow',
        0x12: 'Division by zero',
        0x21: 'Invalid enum value',
        0x22: 'Storage byte array corrupted',
        0x31: 'pop() on empty array',
        0x32: 'Array index out of bounds',
        0x41: 'Memory allocation overflow',
        0x51: 'Zero initialized variable',
      };
      return `Panic: ${panicCodes[code] || `Unknown code 0x${code.toString(16)}`}`;
    } catch {
      return `Panic(uint256) - failed to decode`;
    }
  }
  
  // Custom error - show selector
  return `Custom error: ${selector}`;
}

/**
 * Format an address for display
 */
export function formatAddress(addr: string): string {
  if (!addr) return '0x???';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/**
 * Format value in ETH
 */
export function formatValue(value: string | bigint): string {
  const wei = typeof value === 'string' ? BigInt(value) : value;
  if (wei === 0n) return '';
  
  const eth = Number(wei) / 1e18;
  if (eth >= 0.001) {
    return `${eth.toFixed(4)} ETH`;
  } else {
    return `${wei} wei`;
  }
}

/**
 * Format gas
 */
export function formatGas(gas: number | string): string {
  const g = typeof gas === 'string' ? parseInt(gas, 16) : gas;
  if (g > 1_000_000) {
    return `${(g / 1_000_000).toFixed(2)}M`;
  } else if (g > 1_000) {
    return `${(g / 1_000).toFixed(1)}K`;
  }
  return g.toString();
}

export { KNOWN_SIGNATURES, signatureCache };
