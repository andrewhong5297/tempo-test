import { 
  createWalletClient, 
  createPublicClient,
  http, 
  encodeFunctionData, 
  parseUnits, 
  type Address,
  type Hex,
  toBytes,
  toHex,
  toRlp,
  keccak256,
  hexToBytes,
  bytesToHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import * as dotenv from 'dotenv';

dotenv.config();

// Tempo transaction type
const TEMPO_TX_TYPE = 0x76;

// Token addresses
const TOKEN_ADDRESS = '0x20c0000000000000000000000000000000000000' as Address; //PathUSD
const RECIPIENT_ADDRESS = '0xe7ff2df8253c4c6111269f9ba12d91bd07412615' as Address;

// TIP-20 transfer function signature: transfer(address,uint256)
const TRANSFER_SELECTOR = '0xa9059cbb';

interface TempoCall {
  to: Address | null; // null for contract creation
  value: bigint;
  input: Hex | Uint8Array;
}

interface TempoTransaction {
  chainId: bigint;
  maxPriorityFeePerGas: bigint;
  maxFeePerGas: bigint;
  gasLimit: bigint;
  calls: TempoCall[];
  accessList: any[]; // EIP-2930 access list
  nonceKey: bigint; // 0 = protocol nonce, >0 = user nonces
  nonce: bigint;
  feeToken?: Address;
  feePayerSignature?: Uint8Array;
  validBefore?: bigint;
  validAfter?: bigint;
  keyAuthorization?: any;
  aaAuthorizationList: any[];
}

/**
 * Encode a value for RLP encoding using viem
 */
function encodeRLPValue(value: bigint | number | Hex | Uint8Array | null | undefined): Hex | Uint8Array {
  if (value === null || value === undefined) {
    return '0x' as Hex;
  }
  
  if (typeof value === 'bigint') {
    if (value === 0n) {
      return '0x' as Hex;
    }
    return toHex(value);
  }
  
  if (typeof value === 'number') {
    if (value === 0) {
      return '0x' as Hex;
    }
    return toHex(value);
  }
  
  if (typeof value === 'string' && value.startsWith('0x')) {
    return value as Hex;
  }
  
  if (value instanceof Uint8Array) {
    return bytesToHex(value);
  }
  
  return '0x' as Hex;
}

/**
 * Encode a Call struct for RLP using viem
 */
function encodeCall(call: TempoCall): Hex[] {
  const toValue: Hex = call.to ? (call.to as Hex) : ('0x' as Hex);
  const valueHex = encodeRLPValue(call.value) as Hex;
  const inputHex = typeof call.input === 'string' ? (call.input as Hex) : bytesToHex(call.input);
  
  return [toValue, valueHex, inputHex];
}

/**
 * RLP encode a Tempo transaction payload (unsigned) using viem
 */
function encodeTempoTransactionPayload(tx: TempoTransaction): Hex {
  const items: (Hex | Hex[])[] = [];
  
  // Standard EIP-1559 fields
  items.push(encodeRLPValue(tx.chainId) as Hex);
  items.push(encodeRLPValue(tx.maxPriorityFeePerGas) as Hex);
  items.push(encodeRLPValue(tx.maxFeePerGas) as Hex);
  items.push(encodeRLPValue(tx.gasLimit) as Hex);
  
  // Calls array - map each call to [to, value, input]
  const callsArray: Hex[][] = tx.calls.map(encodeCall);
  items.push(callsArray as any);
  
  // Access list (empty array)
  items.push([]);
  
  // Nonce fields
  items.push(encodeRLPValue(tx.nonceKey) as Hex);
  items.push(encodeRLPValue(tx.nonce) as Hex);
  
  // Optional fields
  items.push(tx.feeToken ? (tx.feeToken as Hex) : ('0x' as Hex));
  items.push(tx.feePayerSignature ? bytesToHex(tx.feePayerSignature) : ('0x' as Hex));
  items.push(tx.validBefore ? (encodeRLPValue(tx.validBefore) as Hex) : ('0x' as Hex));
  items.push(tx.validAfter ? (encodeRLPValue(tx.validAfter) as Hex) : ('0x' as Hex));
  items.push(tx.keyAuthorization ? bytesToHex(tx.keyAuthorization) : ('0x' as Hex));
  items.push(tx.aaAuthorizationList.length > 0 ? tx.aaAuthorizationList.map(a => bytesToHex(a)) : []);
  
  return toRlp(items as any);
}

/**
 * Create the transaction hash for signing using viem
 */
function createTempoTransactionHash(txPayload: Hex): Hex {
  // EIP-2718: keccak256(0x76 || rlp(tx_payload))
  const prefix = toHex(TEMPO_TX_TYPE);
  const combined = (prefix + txPayload.slice(2)) as Hex;
  
  return keccak256(combined);
}

/**
 * Create the final signed transaction using viem
 */
function createSignedTempoTransaction(
  tx: TempoTransaction,
  signature: Hex
): Hex {
  // EIP-2718 format: type || rlp([...tx_fields, signature])
  // Re-encode with signature appended
  
  const items: (Hex | Hex[])[] = [];
  
  // Standard EIP-1559 fields
  items.push(encodeRLPValue(tx.chainId) as Hex);
  items.push(encodeRLPValue(tx.maxPriorityFeePerGas) as Hex);
  items.push(encodeRLPValue(tx.maxFeePerGas) as Hex);
  items.push(encodeRLPValue(tx.gasLimit) as Hex);
  
  // Calls array
  const callsArray: Hex[][] = tx.calls.map(encodeCall);
  items.push(callsArray as any);
  
  // Access list
  items.push([]);
  
  // Nonce fields
  items.push(encodeRLPValue(tx.nonceKey) as Hex);
  items.push(encodeRLPValue(tx.nonce) as Hex);
  
  // Optional fields
  items.push(tx.feeToken ? (tx.feeToken as Hex) : ('0x' as Hex));
  items.push(tx.feePayerSignature ? bytesToHex(tx.feePayerSignature) : ('0x' as Hex));
  items.push(tx.validBefore ? (encodeRLPValue(tx.validBefore) as Hex) : ('0x' as Hex));
  items.push(tx.validAfter ? (encodeRLPValue(tx.validAfter) as Hex) : ('0x' as Hex));
  items.push(tx.keyAuthorization ? bytesToHex(tx.keyAuthorization) : ('0x' as Hex));
  items.push(tx.aaAuthorizationList.length > 0 ? tx.aaAuthorizationList.map(a => bytesToHex(a)) : []);
  
  // Append signature (65 bytes for secp256k1)
  items.push(signature);
  
  const signedPayload = toRlp(items as any);
  const prefix = toHex(TEMPO_TX_TYPE);
  const finalTx = (prefix + signedPayload.slice(2)) as Hex;
  
  return finalTx;
}

async function main() {
  const rpcUrl = process.env.RPC_URL;
  const privateKey = process.env.PRIVATE_KEY;
  
  if (!rpcUrl) {
    throw new Error('RPC_URL not found in .env file');
  }
  
  if (!privateKey) {
    throw new Error('PRIVATE_KEY not found in .env file. Please run: bun run generate-wallet.ts');
  }
  
  const testAccount = privateKeyToAccount(privateKey as `0x${string}`);
  
  console.log(`Using wallet: ${testAccount.address}`);
  console.log('');
  
  console.log('Creating Tempo transaction...');
  console.log(`Token: ${TOKEN_ADDRESS}`);
  console.log(`Recipient: ${RECIPIENT_ADDRESS}`);
  console.log(`Amount: 1 token`);
  
  // Create the transfer calldata using viem's encodeFunctionData
  // transfer(address to, uint256 amount)
  const amount = parseUnits('1', 18); // Assuming 18 decimals
  
  const calldata = encodeFunctionData({
    abi: [{
      type: 'function',
      name: 'transfer',
      inputs: [
        { name: 'to', type: 'address' },
        { name: 'amount', type: 'uint256' }
      ],
      outputs: [{ type: 'bool' }],
      stateMutability: 'nonpayable'
    }],
    functionName: 'transfer',
    args: [RECIPIENT_ADDRESS, amount]
  });
  
  // Use viem's calldata directly (already Hex)
  const calldataHex = calldata as Hex;
  
  // Create public client for RPC calls
  const publicClient = createPublicClient({
    transport: http(rpcUrl),
  });
  
  // Create wallet client for signing
  const walletClient = createWalletClient({
    transport: http(rpcUrl),
    account: testAccount,
  });
  
  const chainId = await publicClient.getChainId();
  const nonce = await publicClient.getTransactionCount({
    address: testAccount.address,
  });
  
  console.log(`Chain ID: ${chainId}`);
  console.log(`Nonce: ${nonce}`);
  console.log(`From: ${testAccount.address}`);
  
  // Create the transaction
  const tempoTx: TempoTransaction = {
    chainId: BigInt(chainId),
    maxPriorityFeePerGas: 1000000000n, // 1 gwei
    maxFeePerGas: 20000000000n, // 20 gwei
    gasLimit: 100000n,
    calls: [{
      to: TOKEN_ADDRESS,
      value: 1000000000000000000n, // 1 token
      input: calldataHex,
    }],
    accessList: [],
    nonceKey: 0n, // Protocol nonce
    nonce: BigInt(nonce),
    aaAuthorizationList: [],
  };
  
  // Encode unsigned transaction using viem
  const txPayload = encodeTempoTransactionPayload(tempoTx);
  console.log('Transaction payload encoded');
  
  // Create hash for signing using viem
  const txHash = createTempoTransactionHash(txPayload);
  console.log(`Transaction hash: ${txHash}`);
  
  // Sign the transaction using viem's standard signing
  const signature = await testAccount.sign({ hash: txHash });
  console.log('Transaction signed');
  const sigBytes = hexToBytes(signature);
  console.log(`Signature: ${signature}`);
  console.log(`Signature length: ${sigBytes.length} bytes, v=${sigBytes[64]}`);
  
  // Create final signed transaction using viem
  const signedTx = createSignedTempoTransaction(tempoTx, signature);
  console.log(`Signed transaction: ${signedTx}`);
  
  // Submit transaction using viem
  console.log('Submitting transaction...');
  try {
    const txHashResult = await publicClient.request({
      method: 'eth_sendRawTransaction',
      params: [signedTx],
    });
    
    console.log(`Transaction submitted! Hash: ${txHashResult}`);
    console.log(`View on explorer: ${rpcUrl.replace('/rpc', '/tx/')}${txHashResult}`);
  } catch (error) {
    console.error('Error submitting transaction:', error);
    throw error;
  }
}

main().catch(console.error);