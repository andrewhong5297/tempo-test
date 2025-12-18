import { 
  createClient,
  http, 
  encodeFunctionData, 
  parseUnits, 
  type Address,
  publicActions,
  walletActions,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { tempoTestnet } from 'viem/chains';
import { tempoActions } from 'viem/tempo';
import * as dotenv from 'dotenv';

dotenv.config();

// Token addresses. get funds from faucet at bottom of the page here https://docs.tempo.xyz/quickstart/faucet#funding-others
const TOKEN_ADDRESS = '0x20c0000000000000000000000000000000000000' as Address; //PathUSD
const FEE_TOKEN_ADDRESS = '0x20c0000000000000000000000000000000000003' as Address; //ThetaUSD
const RECIPIENT_ADDRESS = '0xe7ff2df8253c4c6111269f9ba12d91bd07412615' as Address;

async function main() {
  const rpcUrl = process.env.RPC_URL;
  const privateKey = process.env.PRIVATE_KEY;
  
  if (!rpcUrl) {
    throw new Error('RPC_URL not found in .env file');
  }
  
  if (!privateKey) {
    throw new Error('PRIVATE_KEY not found in .env file. Please run: bun run generate-wallet.ts');
  }
  
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  
  console.log(`Using wallet: ${account.address}`);
  console.log('');
  
  // Create Tempo client with tempoActions extension
  const client = createClient({
    account,
    chain: tempoTestnet.extend({
      feeToken: FEE_TOKEN_ADDRESS,
    }),
    transport: http(rpcUrl),
  })
    .extend(publicActions)
    .extend(walletActions)
    .extend(tempoActions());
    
  // Create the transfer calldata using viem's encodeFunctionData
  const amount = parseUnits('1', 6); // TIP-20 has 6 decimals
  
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
  
  const calls = [
    {
      to: TOKEN_ADDRESS,
      data: calldata,
      value: 0n, // value is not allowed
    },
    {
      to: TOKEN_ADDRESS,
      data: calldata,
      value: 0n, // value is not allowed
    }
  ];
  
  try {
    // Use viem's sendTransactionSync with Tempo's calls property. note that this requires a paid rpc url
    const receipt = await client.sendTransactionSync({
      calls,
      nonceKey: 0n, // Protocol nonce
    });

    console.log(`Creating Tempo transaction with ${calls.length} calls using ${FEE_TOKEN_ADDRESS} as fee token...`);
    console.log(`Calls: \n${calls.map((call, idx) => `  [${idx}] to: ${call.to}, data: ${call.data}`).join('\n')}`);
    console.log(`\n===============================================`)    
    console.log(`✅ Transaction submitted!`);
    console.log(`View on explorer: https://explore.tempo.xyz/tx/${receipt.transactionHash}`);
    console.log(`===============================================`)

    // Use trace_replayTransaction RPC method to get traces
    console.log('Fetching transaction traces...');
    const traceResult = await (client.request as <T = unknown>(args: { method: string; params: unknown[] }) => Promise<T>)({
      method: 'trace_replayTransaction',
      params: [receipt.transactionHash, ['trace']],
    });
    
    console.log('Transaction traces:');
    console.log(JSON.stringify(traceResult, null, 2));
  } catch (error) {
    console.error('Error submitting transaction:', error);
    throw error;
  }
}

main().catch(console.error);